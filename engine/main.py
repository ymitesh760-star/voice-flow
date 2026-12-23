from __future__ import annotations

import json
import platform
import subprocess
import time
from typing import Any, Literal, Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from database import (
    add_dictionary_entry,
    delete_dictionary_entry,
    delete_transcript,
    get_dictionary,
    get_engine_settings,
    get_history,
    get_setting,
    get_stats,
    init_db,
    save_transcript,
    set_setting,
)
from polish import PolishMode, polish_text
from transcriber import TranscriberAdapter, test_groq_key

START_TIME = time.time()

init_db()
transcriber = TranscriberAdapter()

app = FastAPI(
    title="voice-flow Local Engine",
    description="Local-first AI voice dictation engine with Apple Silicon mlx-whisper and Groq BYOK.",
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "null",  # Electron file:// origin
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _copy_to_clipboard(text: str) -> tuple[bool, Optional[str]]:
    if platform.system() == "Darwin":
        try:
            subprocess.run(
                ["pbcopy"],
                input=text.encode("utf-8"),
                check=True,
                timeout=3,
            )
            return True, None
        except Exception:
            pass
    try:
        import pyperclip

        pyperclip.copy(text)
        return True, None
    except Exception as exc:
        return False, str(exc)


def _trigger_paste() -> tuple[bool, Optional[str]]:
    system = platform.system()
    if system == "Darwin":
        try:
            proc = subprocess.run(
                [
                    "osascript",
                    "-e",
                    'tell application "System Events" to keystroke "v" using command down',
                ],
                capture_output=True,
                text=True,
                timeout=4,
                check=False,
            )
            if proc.returncode != 0:
                err = (proc.stderr or "").strip() or "osascript paste failed"
                return False, err
            return True, None
        except Exception as exc:
            return False, str(exc)

    # Cross-platform fallback for Windows / Linux (Ctrl+V via pyautogui)
    try:
        import pyautogui  # type: ignore

        pyautogui.hotkey("ctrl", "v")
        return True, None
    except ImportError:
        return (
            False,
            f"Text copied to clipboard. Install pyautogui for auto Ctrl+V paste on {system}.",
        )
    except Exception as exc:
        return False, str(exc)


class PolishRequest(BaseModel):
    text: str = Field(..., description="Raw transcript text to clean and format")
    mode: PolishMode = Field(default="casual")
    custom_terms: Optional[list[Any]] = Field(default=None)


class DictionaryCreateRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=120)
    replacement: str = Field(..., min_length=1, max_length=120)
    category: str = Field(default="tech", max_length=40)


class ClipboardRequest(BaseModel):
    text: str
    paste: bool = Field(default=False)


class SettingsUpdateRequest(BaseModel):
    transcription_engine: Optional[Literal["local", "groq"]] = None
    groq_api_key: Optional[str] = None
    language: Optional[str] = None


class GroqTestRequest(BaseModel):
    api_key: Optional[str] = None


@app.get("/health")
def health_check() -> dict[str, Any]:
    stats = get_stats()
    settings = get_engine_settings()
    return {
        "status": "ok",
        "engine": "voice-flow-engine",
        "version": "0.3.0",
        "uptime_ms": int((time.time() - START_TIME) * 1000),
        "total_transcripts": stats["total_transcripts"],
        **transcriber.get_status(),
        **settings,
    }


@app.get("/settings")
def read_settings() -> dict[str, Any]:
    return get_engine_settings()


@app.post("/settings")
def update_settings(payload: SettingsUpdateRequest) -> dict[str, Any]:
    if payload.transcription_engine is not None:
        set_setting("transcription_engine", payload.transcription_engine)
    if payload.groq_api_key is not None:
        set_setting("groq_api_key", payload.groq_api_key.strip())
    if payload.language is not None:
        set_setting("language", payload.language.strip() or "auto")
    return get_engine_settings()


@app.post("/groq/test")
def test_groq_endpoint(
    payload: Optional[GroqTestRequest] = None,
    x_groq_api_key: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    key = ""
    if payload and payload.api_key:
        key = payload.api_key.strip()
    elif x_groq_api_key:
        key = x_groq_api_key.strip()
    else:
        key = get_setting("groq_api_key", "")
    return test_groq_key(key)


@app.post("/polish")
def polish_endpoint(payload: PolishRequest) -> dict[str, Any]:
    start = time.perf_counter()
    terms = payload.custom_terms
    if terms is None:
        terms = get_dictionary()
    cleaned, removed = polish_text(payload.text, mode=payload.mode, custom_terms=terms)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    words = len([w for w in cleaned.split() if w.strip()])
    return {
        "raw_text": payload.text,
        "polished_text": cleaned,
        "mode": payload.mode,
        "removed_fillers": removed,
        "word_count": words,
        "processing_time_ms": round(elapsed_ms, 2),
    }


@app.post("/transcribe")
async def transcribe_endpoint(
    file: UploadFile = File(...),
    mode: str = Form("casual"),
    duration_ms: int = Form(0),
    language: Optional[str] = Form(None),
    engine_mode: Optional[str] = Form(None),
    custom_terms: Optional[str] = Form(None),
    fallback_text: Optional[str] = Form(None),
    auto_paste: bool = Form(True),
    x_groq_api_key: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    normalized_mode: PolishMode = (
        mode if mode in ("casual", "formal", "code_prompt") else "casual"
    )
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")

    terms: list[Any] = get_dictionary()
    if custom_terms:
        try:
            parsed = json.loads(custom_terms)
            if isinstance(parsed, list):
                terms = parsed + terms
        except Exception:
            pass

    selected_engine = engine_mode or get_setting("transcription_engine", "local")
    if selected_engine not in ("local", "groq"):
        selected_engine = "local"

    effective_groq_key = (
        (x_groq_api_key or "").strip() or get_setting("groq_api_key", "")
    )

    effective_language = (
        language.strip() if language and language.strip() else get_setting("language", "auto")
    )

    try:
        result = transcriber.transcribe_bytes(
            audio_bytes=audio_bytes,
            filename=file.filename or "recording.webm",
            language=effective_language,
            custom_terms=terms,
            fallback_text=fallback_text,
            engine_mode=selected_engine,
            groq_api_key=effective_groq_key,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}")

    polish_start = time.perf_counter()
    cleaned, removed = polish_text(
        result["raw_text"], mode=normalized_mode, custom_terms=terms
    )
    polish_ms = (time.perf_counter() - polish_start) * 1000.0
    total_ms = round(result["processing_time_ms"] + polish_ms, 2)
    final_duration = duration_ms if duration_ms > 0 else result["duration_ms"]

    if not cleaned.strip():
        return {
            "id": 0,
            "raw_text": result["raw_text"],
            "polished_text": "",
            "mode": normalized_mode,
            "duration_ms": final_duration,
            "processing_time_ms": total_ms,
            "word_count": 0,
            "wpm": 0.0,
            "engine_used": result["engine_used"],
            "model_loaded": result["model_loaded"],
            "removed_fillers": removed,
            "copied": False,
            "pasted": False,
            "paste_error": None,
            "notice": "No speech detected.",
            "created_at": "",
        }

    record = save_transcript(
        raw_text=result["raw_text"],
        polished_text=cleaned,
        mode=normalized_mode,
        duration_ms=final_duration,
        processing_time_ms=total_ms,
        engine_used=result["engine_used"],
    )

    copied = False
    pasted = False
    paste_error: Optional[str] = None
    if auto_paste:
        copied, copy_err = _copy_to_clipboard(cleaned)
        if copied:
            time.sleep(0.06)
            pasted, paste_error = _trigger_paste()
        else:
            paste_error = copy_err

    return {
        **record,
        "removed_fillers": removed,
        "model_loaded": result["model_loaded"],
        "copied": copied,
        "pasted": pasted,
        "paste_error": paste_error,
        "notice": result["notice"],
    }


@app.get("/history")
def list_history(
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    return {
        "items": get_history(query=q, limit=limit),
        "stats": get_stats(),
    }


@app.delete("/history/{transcript_id}")
def remove_history(transcript_id: int) -> dict[str, Any]:
    deleted = delete_transcript(transcript_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Transcript not found.")
    return {"deleted": True, "id": transcript_id, "stats": get_stats()}


@app.get("/dictionary")
def list_dictionary() -> dict[str, Any]:
    return {"items": get_dictionary()}


@app.post("/dictionary")
def upsert_dictionary(payload: DictionaryCreateRequest) -> dict[str, Any]:
    entry = add_dictionary_entry(
        word=payload.word,
        replacement=payload.replacement,
        category=payload.category,
    )
    return {"item": entry}


@app.delete("/dictionary/{entry_id}")
def remove_dictionary(entry_id: int) -> dict[str, Any]:
    deleted = delete_dictionary_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Dictionary entry not found.")
    return {"deleted": True, "id": entry_id}


@app.post("/clipboard")
def copy_to_clipboard(payload: ClipboardRequest) -> dict[str, Any]:
    copied, copy_err = _copy_to_clipboard(payload.text)
    if not copied:
        return {"copied": False, "pasted": False, "error": copy_err}
    if payload.paste:
        time.sleep(0.06)
        pasted, paste_err = _trigger_paste()
        return {"copied": True, "pasted": pasted, "error": paste_err}
    return {"copied": True, "pasted": False, "error": None}


@app.post("/paste")
def paste_to_active_app(payload: ClipboardRequest) -> dict[str, Any]:
    """Copy text and trigger Cmd+V (macOS) or Ctrl+V (Windows/Linux)."""
    copied, copy_err = _copy_to_clipboard(payload.text)
    if not copied:
        return {"copied": False, "pasted": False, "error": copy_err}
    time.sleep(0.08)
    pasted, paste_err = _trigger_paste()
    return {"copied": True, "pasted": pasted, "error": paste_err}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=8765, reload=False)
