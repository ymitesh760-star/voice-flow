# voice flow

100% free, local-first AI voice-to-text dictation app with optional BYOK Groq Whisper cloud speed across macOS, Windows, and Android.

![Release v1.1.0](https://img.shields.io/badge/release-v1.1.0-22C55E)
![Platforms](https://img.shields.io/badge/platforms-macOS%20arm64%20%7C%20Windows%20x64%20%7C%20Android-18181B)
![ASR](https://img.shields.io/badge/ASR-mlx--whisper%20%2B%20Groq%20v3--turbo-7857FF)

---

## Downloads (v1.1.0)

| Platform | Download | Size / Status |
| --- | --- | --- |
| **macOS** (Apple Silicon) | [Download `.dmg`](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.1.0/voice.flow-0.1.0-arm64.dmg) | ~102 MB · Live (`arm64`) |
| **Windows** (x64) | [Download `.exe`](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.1.0/voice.flow.Setup.0.1.0.exe) | ~88 MB · Live (`x64`) |
| **Android** (`.apk`) | Deferred until EAS free quota reset on **Jan 1, 2027** | `mobile/` untouched |

See **[All Releases](https://github.com/ymitesh760-star/voice-flow/releases/latest)** for release notes and previous builds.

### macOS Gatekeeper Fix

Because the local `.dmg` build is unsigned, if macOS blocks the first launch run:

```bash
xattr -dr com.apple.quarantine "/Applications/voice flow.app"
```

---

## What's New in v1.1.0

- **ASR Research Pillars 1–4**
  - **Pillar 1 — VAD & Silence Gating:** Pre-upload duration (`< 350 ms`) and energy gates plus post-ASR `verbose_json` confidence/hallucination filtering (`no_speech_prob`, `avg_logprob`, `compression_ratio`).
  - **Pillar 2 — Language Confidence Routing:** Accurate **Auto-detect** for **English (`EN`)**, **Marathi (`MR`)**, **German (`DE`)**, and **code-switched Hinglish** (with Devanagari → Roman Hinglish output and Marathi marker protection; separate `"Hindi"` option removed with auto-migration to `"hinglish"`).
  - **Pillar 3 — Smart Prompt Conditioning:** Bounded **14-term** custom vocabulary guard (`<= 40` chars per term) with anti-drift exclusions so prompts never bias German, Marathi, or Auto-detect toward English.
  - **Pillar 4 — Engine Parity & Telemetry:** Aligned `mlx-whisper` and Groq `whisper-large-v3-turbo` pipelines with transient `5xx`/network retry backoff and zero-secret `[voice-flow]` telemetry logs.
- **Desktop Menu Bar (`VF`) & Floating Pill Parity**
  - Quick tray controls for **Start/Stop Dictation (`⌥ Space`)**, **Toggle Floating Pill**, **Hold-to-Talk**, **Language** submenu (`Auto-detect`, `Hinglish (Roman)`, `English`, `Marathi`), **Smart Auto-Hide**, **Reset Pill Position**, **Open History**, and **Open Settings**.
  - **Double-tap (`260 ms`)** on the floating pill cancels any active recording cleanly and hides the pill.
- **Mobile (`mobile/`):** Kept completely untouched in `v1.1.0` while awaiting the EAS free-tier quota reset on **Jan 1, 2027**.

---

## Architecture Overview

- **`engine/`** — FastAPI local backend on `127.0.0.1:8765` with SQLite (`voice_flow.db`), `mlx-whisper` (Apple Silicon), Groq BYOK (`whisper-large-v3-turbo`), deterministic polisher, and cross-platform auto-paste (`pbcopy`/`osascript` on macOS, `pyperclip`/`pyautogui` on Windows/Linux).
- **`ui/`** — Electron + React + Vite + TypeScript + Tailwind CSS desktop app (Control Hub, floating pill window, menu bar tray, and Supabase Auth with Guest mode).
- **`mobile/`** — Expo SDK 52 (React Native + TypeScript) Android app with native `VoiceFlowBubbleService`, `VoiceFlowInputMethodService`, and `VoiceFlowTileService` config plugins.
- **`.github/workflows/release.yml`** — Automated macOS `.dmg` (`arm64`) and Windows `.exe` (`x64`) release builds triggered on `v*` tags or `workflow_dispatch`.

---

## Quick Start (Development)

### 1. Start the Python Engine
```bash
cd engine
source venv/bin/activate
uvicorn main:app --host 127.0.0.1 --port 8765
```

### 2. Start the Electron Desktop App
```bash
cd ui
npm install
npm run electron:dev
```

### 3. Build Desktop Release Locally (macOS)
```bash
cd ui
npm run build:mac
```
