from __future__ import annotations

import json
import os
import platform
import shutil
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import wave
from pathlib import Path
from typing import Any, Iterable, Optional

TURBO_MODEL = "mlx-community/whisper-large-v3-turbo"
SMALL_MODEL = "mlx-community/whisper-small-mlx"
GROQ_WHISPER_MODEL = "whisper-large-v3-turbo"
GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models"

BASE_CONTEXT_TERMS = [
    "Mitesh Yadav",
    "voice-flow",
    "React",
    "FastAPI",
    "Python",
    "TypeScript",
    "Tailwind CSS",
]


def _pick_default_model() -> str:
    env_model = os.environ.get("VOICE_FLOW_MLX_MODEL")
    if env_model:
        return env_model
    hf_cache = Path.home() / ".cache" / "huggingface" / "hub"
    turbo_dir = hf_cache / "models--mlx-community--whisper-large-v3-turbo"
    if turbo_dir.exists() and (turbo_dir / "snapshots").exists():
        snapshots = list((turbo_dir / "snapshots").iterdir())
        if snapshots:
            return TURBO_MODEL
    return SMALL_MODEL


def _detect_apple_chip() -> str:
    if platform.system() != "Darwin":
        return platform.processor() or "Unknown"
    try:
        out = subprocess.check_output(
            ["sysctl", "-n", "machdep.cpu.brand_string"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=2,
        ).strip()
        if out:
            return out
    except Exception:
        pass
    return "Apple Silicon" if platform.machine() == "arm64" else platform.machine()


def _wav_duration_ms(file_path: Path) -> int:
    try:
        with wave.open(str(file_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate > 0:
                return int((frames / float(rate)) * 1000)
    except Exception:
        pass
    return 0


def _convert_to_16k_wav(input_path: Path, output_path: Path, ffmpeg_bin: str) -> bool:
    """Convert any uploaded audio to clean 16kHz, mono, 16-bit PCM WAV."""
    try:
        proc = subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(input_path),
                "-vn",
                "-ar",
                "16000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(output_path),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=25,
            check=False,
        )
        return (
            proc.returncode == 0
            and output_path.exists()
            and output_path.stat().st_size > 44
        )
    except Exception:
        return False


def _build_initial_prompt(custom_terms: Optional[Iterable[Any]] = None) -> str:
    seen: set[str] = set()
    ordered: list[str] = []

    def add(term: str) -> None:
        clean = term.strip()
        if not clean or len(clean) > 40:
            return
        key = clean.lower()
        # Anti-drift guard: never re-introduce removed "Hindi" label
        if key in ("hindi", "hi") or key in seen:
            return
        seen.add(key)
        ordered.append(clean)

    for term in BASE_CONTEXT_TERMS:
        add(term)

    if custom_terms:
        for item in custom_terms:
            if isinstance(item, str):
                add(item)
            elif isinstance(item, dict):
                repl = str(item.get("replacement", "")).strip()
                if repl:
                    add(repl)

    # Cap to 14 concise terms so prompt conditioning improves spelling without causing drift
    return ", ".join(ordered[:14]) + "."


def _encode_multipart(
    fields: dict[str, str],
    file_field: str,
    filename: str,
    content_type: str,
    file_bytes: bytes,
) -> tuple[bytes, str]:
    boundary = f"----VoiceFlowBoundary{uuid.uuid4().hex}"
    chunks: list[bytes] = []

    for name, value in fields.items():
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(
            f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8")
        )
        chunks.append(f"{value}\r\n".encode("utf-8"))

    chunks.append(f"--{boundary}\r\n".encode("utf-8"))
    chunks.append(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'.encode(
            "utf-8"
        )
    )
    chunks.append(f"Content-Type: {content_type}\r\n\r\n".encode("utf-8"))
    chunks.append(file_bytes)
    chunks.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    body = b"".join(chunks)
    return body, f"multipart/form-data; boundary={boundary}"


def _groq_ssl_context() -> ssl.SSLContext:
    """Use certifi CA bundle so macOS Python builds verify api.groq.com cleanly."""
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


def test_groq_key(api_key: str) -> dict[str, Any]:
    """Validate a user-supplied Groq API key without storing it."""
    key = (api_key or "").strip()
    if not key:
        return {"valid": False, "message": "API key is empty.", "latency_ms": 0}

    start = time.perf_counter()
    req = urllib.request.Request(
        GROQ_MODELS_URL,
        headers={
            "Authorization": f"Bearer {key}",
            "User-Agent": "voice-flow/0.3.0",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=8, context=_groq_ssl_context()) as resp:
            elapsed = round((time.perf_counter() - start) * 1000.0, 1)
            if resp.status == 200:
                return {
                    "valid": True,
                    "message": "Groq API key verified.",
                    "latency_ms": elapsed,
                }
            return {
                "valid": False,
                "message": f"Unexpected status {resp.status} from Groq.",
                "latency_ms": elapsed,
            }
    except urllib.error.HTTPError as exc:
        elapsed = round((time.perf_counter() - start) * 1000.0, 1)
        if exc.code in (401, 403):
            msg = "Invalid Groq API key."
        else:
            msg = f"Groq returned HTTP {exc.code}."
        return {"valid": False, "message": msg, "latency_ms": elapsed}
    except Exception as exc:
        elapsed = round((time.perf_counter() - start) * 1000.0, 1)
        return {
            "valid": False,
            "message": f"Connection error: {exc}",
            "latency_ms": elapsed,
        }


LANGUAGE_CODE_MAP: dict[str, Optional[str]] = {
    "auto": None,
    "auto-detect": None,
    "hinglish": None,
    "mixed": None,
    "english": "en",
    "english (india)": "en",
    "english (us)": "en",
    "english (uk)": "en",
    "en-in": "en",
    "en-us": "en",
    "en-gb": "en",
    "en": "en",
    "hindi": "hi",
    "hi": "hi",
    "marathi": "mr",
    "mr": "mr",
    "gujarati": "gu",
    "gu": "gu",
    "bengali": "bn",
    "bn": "bn",
    "tamil": "ta",
    "ta": "ta",
    "telugu": "te",
    "te": "te",
    "kannada": "kn",
    "kn": "kn",
    "malayalam": "ml",
    "ml": "ml",
    "punjabi": "pa",
    "pa": "pa",
    "urdu": "ur",
    "ur": "ur",
    "spanish": "es",
    "es": "es",
    "french": "fr",
    "fr": "fr",
    "german": "de",
    "de": "de",
    "portuguese": "pt",
    "pt": "pt",
    "italian": "it",
    "it": "it",
    "dutch": "nl",
    "nl": "nl",
    "russian": "ru",
    "ru": "ru",
    "arabic": "ar",
    "ar": "ar",
    "turkish": "tr",
    "tr": "tr",
    "japanese": "ja",
    "ja": "ja",
    "korean": "ko",
    "ko": "ko",
    "chinese": "zh",
    "zh": "zh",
    "indonesian": "id",
    "id": "id",
    "vietnamese": "vi",
    "vi": "vi",
    "thai": "th",
    "th": "th",
    "polish": "pl",
    "pl": "pl",
    "ukrainian": "uk",
    "uk": "uk",
}


def _normalize_language(language: Optional[str]) -> Optional[str]:
    """Map UI language codes or display names to Whisper ISO-639-1 codes, or None for Auto-detect."""
    if not language:
        return None
    raw = language.strip().lower()
    if raw in LANGUAGE_CODE_MAP:
        return LANGUAGE_CODE_MAP[raw]
    if raw.startswith("en-"):
        return "en"
    if "-" in raw:
        return raw.split("-", 1)[0]
    return raw


def _transcribe_with_groq(
    audio_bytes: bytes,
    filename: str,
    api_key: str,
    language: Optional[str],
    prompt: Optional[str],
) -> dict[str, Any]:
    start = time.perf_counter()
    key = (api_key or "").strip()
    if not key:
        raise RuntimeError(
            "Groq API key missing. Add your free key in Settings (console.groq.com/keys)."
        )

    suffix = Path(filename).suffix.lower()
    content_type = "audio/wav" if suffix == ".wav" else "audio/webm"
    iso_lang = _normalize_language(language)

    fields: dict[str, str] = {
        "model": GROQ_WHISPER_MODEL,
        "response_format": "json",
        "temperature": "0",
    }
    if iso_lang:
        fields["language"] = iso_lang
    # Only include English dictionary prompt when English is explicitly selected
    if prompt:
        fields["prompt"] = prompt

    print(
        f"[voice-flow] transcribe engine=groq model={GROQ_WHISPER_MODEL} "
        f"language={iso_lang or 'auto'} prompt={'yes' if prompt else 'no'}",
        flush=True,
    )

    body, ct_header = _encode_multipart(
        fields=fields,
        file_field="file",
        filename=filename,
        content_type=content_type,
        file_bytes=audio_bytes,
    )

    req = urllib.request.Request(
        GROQ_TRANSCRIBE_URL,
        data=body,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": ct_header,
            "User-Agent": "voice-flow/0.3.0",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=25, context=_groq_ssl_context()) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            err_body = exc.read().decode("utf-8", errors="ignore")
            parsed = json.loads(err_body)
            detail = parsed.get("error", {}).get("message", "") or err_body
        except Exception:
            detail = f"HTTP {exc.code}"
        raise RuntimeError(f"Groq Whisper error: {detail}") from exc

    elapsed_ms = (time.perf_counter() - start) * 1000.0
    text = str(data.get("text", "")).strip()
    return {
        "raw_text": text,
        "processing_time_ms": round(elapsed_ms, 2),
        "engine_used": "groq-whisper",
        "model_loaded": True,
        "language_used": language or "en",
        "notice": None,
    }


class TranscriberAdapter:
    """Dual transcription adapter: Local mlx-whisper (Apple Silicon) + Groq BYOK Cloud."""

    def __init__(self) -> None:
        self.system = platform.system()
        self.arch = platform.machine()
        self.apple_silicon = self.system == "Darwin" and self.arch == "arm64"
        self.chip = _detect_apple_chip()
        self.python_version = platform.python_version()
        self.ffmpeg_path = shutil.which("ffmpeg")
        self.ffmpeg_available = self.ffmpeg_path is not None
        self.model_name = _pick_default_model()
        self.adapter_name = "fallback-adapter"
        self.model_loaded = False
        self.status_message = ""
        self._mlx_whisper: Any = None
        self._probe_backends()

    def _probe_backends(self) -> None:
        if not self.apple_silicon:
            self.adapter_name = "groq-ready"
            self.model_loaded = False
            self.status_message = (
                "Non-Apple Silicon host detected; use Groq Cloud BYOK mode for fast transcription."
            )
            return

        try:
            import mlx_whisper  # type: ignore

            self._mlx_whisper = mlx_whisper
            self.adapter_name = "mlx-whisper"
            self.model_loaded = True
            self.status_message = (
                f"mlx-whisper ready on {self.chip} ({self.model_name})."
            )
        except Exception as exc:
            self._mlx_whisper = None
            self.adapter_name = "fallback-adapter"
            self.model_loaded = False
            self.status_message = (
                f"mlx-whisper not available ({type(exc).__name__}); Groq BYOK mode available."
            )

    def get_status(self) -> dict[str, Any]:
        return {
            "adapter": self.adapter_name,
            "model_loaded": self.model_loaded,
            "model_name": self.model_name if self.model_loaded else None,
            "groq_model": GROQ_WHISPER_MODEL,
            "groq_available": True,
            "apple_silicon": self.apple_silicon,
            "arch": self.arch,
            "system": self.system,
            "chip": self.chip,
            "python_version": self.python_version,
            "ffmpeg_available": self.ffmpeg_available,
            "message": self.status_message,
        }

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "recording.webm",
        language: Optional[str] = "en",
        custom_terms: Optional[Iterable[Any]] = None,
        fallback_text: Optional[str] = None,
        engine_mode: str = "local",
        groq_api_key: Optional[str] = None,
    ) -> dict[str, Any]:
        start = time.perf_counter()
        suffix = Path(filename).suffix or ".webm"
        duration_ms = 0
        iso_lang = _normalize_language(language)
        # Critical: only send the English tech dictionary prompt when English is explicitly selected,
        # otherwise Whisper biases toward English output even when Marathi/Hindi/other languages are spoken.
        prompt: Optional[str] = (
            _build_initial_prompt(custom_terms) if iso_lang == "en" else None
        )

        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(audio_bytes)
            raw_path = Path(tmp.name)

        wav_path: Optional[Path] = None
        target_path = raw_path

        try:
            # Always normalize through ffmpeg to clean 16kHz mono 16-bit PCM WAV when available
            if self.ffmpeg_path:
                candidate = raw_path.with_suffix(".16k.wav")
                if _convert_to_16k_wav(raw_path, candidate, self.ffmpeg_path):
                    wav_path = candidate
                    target_path = wav_path

            if target_path.suffix.lower() == ".wav":
                duration_ms = _wav_duration_ms(target_path)

            # Pre-upload/pre-ASR duration gate: skip ultra-short (<350ms) clips cleanly
            if 0 < duration_ms < 350:
                elapsed_ms = (time.perf_counter() - start) * 1000.0
                return {
                    "raw_text": "",
                    "processing_time_ms": round(elapsed_ms, 2),
                    "duration_ms": duration_ms,
                    "engine_used": "vad-gate",
                    "model_loaded": self.model_loaded,
                    "language_used": iso_lang or "auto",
                    "notice": "No speech detected.",
                }

            # Cloud BYOK path: Groq Whisper API (whisper-large-v3-turbo)
            if engine_mode == "groq":
                send_bytes = target_path.read_bytes()
                send_name = target_path.name
                groq_res = _transcribe_with_groq(
                    audio_bytes=send_bytes,
                    filename=send_name,
                    api_key=groq_api_key or "",
                    language=language,
                    prompt=prompt,
                )
                return {**groq_res, "duration_ms": duration_ms}

            # Local Apple Silicon path: mlx-whisper
            if self._mlx_whisper is not None and self.model_loaded:
                print(
                    f"[voice-flow] transcribe engine=mlx-whisper model={self.model_name} "
                    f"language={iso_lang or 'auto'} prompt={'yes' if prompt else 'no'}",
                    flush=True,
                )

                mlx_kwargs: dict[str, Any] = {
                    "path_or_hf_repo": self.model_name,
                    "language": iso_lang,
                    "temperature": 0.0,
                    "condition_on_previous_text": False,
                    "fp16": self.apple_silicon,
                    "no_speech_threshold": 0.55,
                }
                if prompt:
                    mlx_kwargs["initial_prompt"] = prompt

                result = self._mlx_whisper.transcribe(str(target_path), **mlx_kwargs)
                text = str(result.get("text", "")).strip()
                elapsed_ms = (time.perf_counter() - start) * 1000.0
                detected = str(result.get("language") or iso_lang or "auto")
                print(
                    f"[voice-flow] telemetry engine_used=mlx-whisper detected_lang={detected} latency_ms={round(elapsed_ms, 1)}",
                    flush=True,
                )
                return {
                    "raw_text": text,
                    "processing_time_ms": round(elapsed_ms, 2),
                    "duration_ms": duration_ms,
                    "engine_used": "mlx-whisper",
                    "model_loaded": True,
                    "language_used": detected,
                    "notice": None,
                }

            if fallback_text and fallback_text.strip():
                text = fallback_text.strip()
                elapsed_ms = (time.perf_counter() - start) * 1000.0
                return {
                    "raw_text": text,
                    "processing_time_ms": round(elapsed_ms, 2),
                    "duration_ms": duration_ms,
                    "engine_used": "web-speech+local-polish",
                    "model_loaded": False,
                    "language_used": language or "en",
                    "notice": "Local model unavailable; used live speech caption fallback.",
                }

            raise RuntimeError(
                "Local mlx-whisper is unavailable. Switch to Groq Cloud (BYOK) in Settings."
            )
        finally:
            try:
                raw_path.unlink(missing_ok=True)
            except Exception:
                pass
            if wav_path is not None:
                try:
                    wav_path.unlink(missing_ok=True)
                except Exception:
                    pass
