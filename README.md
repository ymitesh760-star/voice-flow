# voice flow

100% free, local-first AI voice-to-text dictation app with **Direct Groq BYOK Cloud Mode** across **macOS**, **Windows**, and **Android**.

![Release v1.1.1](https://img.shields.io/badge/release-v1.1.1-22C55E)
![macOS arm64](https://img.shields.io/badge/macOS-arm64-18181B)
![Windows x64](https://img.shields.io/badge/Windows-x64-18181B)
![Android](https://img.shields.io/badge/Android-APK-22C55E)
![ASR](https://img.shields.io/badge/ASR-mlx--whisper%20%2B%20Groq%20whisper--large--v3--turbo-7857FF)

---

## Downloads (v1.1.1)

| Platform | Download | Notes |
| --- | --- | --- |
| **macOS** (Apple Silicon) | [Download `.dmg` (`arm64`)](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.1.1/voice.flow-1.1.1-arm64.dmg) | Apple Silicon (`M1`–`M4`) · Direct Groq BYOK + optional local `mlx-whisper` |
| **Windows** (x64) | [Download `.exe` (`x64`)](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.1.1/voice.flow.Setup.1.1.1.exe) | NSIS installer · Direct Groq BYOK |
| **Android** (`.apk`) | [voice-flow-1.1.1.apk](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.1.1/voice-flow-1.1.1.apk) | Direct APK install · Voice Flow Keyboard (IME) + Floating Bubble |

See **[All Releases](https://github.com/ymitesh760-star/voice-flow/releases/latest)** for all published binaries and release notes.

### macOS Gatekeeper Fix

Because the local `.dmg` build is unsigned, if macOS blocks the first launch run:

```bash
xattr -cr /Applications/"voice flow.app"
```

---

## Key Features

- **Direct Groq BYOK Cloud Mode (Desktop & Android):** Paste your free Groq API key from [console.groq.com/keys](https://console.groq.com/keys) and dictate immediately with **zero dependency** on a local Python backend (`127.0.0.1:8765`). Shows **`Groq Ready`** (green dot) whenever a key is configured — **`Engine Offline`** only appears when both `:8765` and a Groq key are absent.
- **Optional Local Engine Fallback:** Run `engine/` (FastAPI on `127.0.0.1:8765` + SQLite + `mlx-whisper`) on Apple Silicon Macs for fully offline transcription.
- **Multilingual & Roman Hinglish:** Canonical language modes synced across the app, floating bubble, and native keyboard: **Auto-detect** (`auto`), **Hinglish (Roman)** (`hinglish` with Devanagari → Roman transliteration while preserving English/brand names), **Hindi (Devanagari)** (`hi`), **English** (`en`), and **Marathi** (`mr`).
- **macOS Desktop Experience:** Minimal `VF` menu bar tray with quick controls, draggable floating pill overlay with edge-snap & double-tap (`260 ms`) close, global shortcut (`⌥ Space`), **Casual / Work / Code** modes, WPM & streak stats, and local transcript history.
- **Payment-Safe Android Keyboard (No Accessibility Needed):** Native **Voice Flow Keyboard** (`InputMethodService` + `InputConnection.commitText`) redesigned with an obsidian Material 3 capsule UI (`#0B0D12` surface, `#1F2430` top hairline, `#FACC15` active state, rounded `15dp` keycaps). **Zero `AccessibilityService` required**, so **GPay, PhonePe, Paytm, and banking apps are never blocked**.

---

## Quick Start & Setup

### End-User Setup

#### Desktop (macOS `.dmg` / Windows `.exe`)
1. Install the app from the **Downloads** table above *(on macOS, run the `xattr` fix if prompted by Gatekeeper)*.
2. Open **Settings**, paste your free Groq API key from [console.groq.com/keys](https://console.groq.com/keys), and tap **Save** → **Test Key**.
3. Press **`Option + Space`** (`Alt + Space` on Windows) anywhere to dictate.

#### Android (`.apk`)
1. Install the `.apk` on your phone, open **voice flow → Settings**, paste your free Groq API key, and tap **Save Key** → **Test Key**.
2. Tap **Enable Voice Flow Keyboard** to open **Languages & Input → Virtual Keyboard**, toggle **voice flow** ON, and switch anytime using the globe icon (`🌐`).
3. *(Optional)* Tap **Enable Floating Bubble** to allow **Display over other apps** and dictate from any screen with instant clipboard copy.

### Developer Local Setup

#### 1. Desktop UI (`ui/`)
```bash
cd ui
npm install
npm run electron:dev
```

#### 2. Optional Local Python Engine (`engine/`)
```bash
cd engine
source venv/bin/activate
uvicorn main:app --host 127.0.0.1 --port 8765
```

#### 3. Android App (`mobile/`)
```bash
cd mobile
npm install
npx eas-cli build -p android --profile preview
```

---

## Privacy & Security

- **BYOK Local Storage:** Your Groq API key is stored locally on your device (`localStorage` on desktop, `expo-secure-store` / `SharedPreferences` on Android) — never hardcoded or sent to any third-party proxy.
- **No Payment-Screen Accessibility Listeners:** Android uses native `InputMethodService` (`commitText`) with **zero `AccessibilityService`**, keeping UPI and banking apps completely unaffected.
- **Clipboard Fallback:** When using the floating bubble overlay on Android, transcripts copy cleanly to the clipboard with zero invasive permissions.

---

## Architecture & Repository Structure

```text
voice-flow/
├── ui/                          # Electron + React + Vite + TypeScript + Tailwind desktop app
│   ├── electron/                # main.cjs (tray, floating pill, shortcuts) & preload.cjs
│   └── src/                     # Control Hub, FloatingPillWindow, groqDirect.ts, api.ts
├── engine/                      # Optional FastAPI local backend (127.0.0.1:8765)
│   ├── main.py                  # REST API (/health, /transcribe, /polish, /history, /paste)
│   ├── transcriber.py           # mlx-whisper (Apple Silicon) + Groq BYOK adapter
│   ├── polish.py                # Deterministic filler cleanup & non-Latin preservation
│   └── database.py              # Local SQLite persistence (voice_flow.db)
├── mobile/                      # Expo SDK 52 (React Native + TypeScript) Android app
│   ├── plugins/                 # withVoiceFlowKeyboard.js (IME) & withVoiceFlowBubble.js
│   ├── src/                     # Groq client, transliteration, storage & native bridges
│   └── App.tsx                  # Standalone app (Record, History, Settings)
├── docs/                        # Launch video assets & documentation
└── .github/workflows/
    └── release.yml              # Automated macOS (.dmg) & Windows (.exe) GitHub Releases
```

---

## Troubleshooting FAQ

- **macOS says `"voice flow" is damaged and can't be opened` (Gatekeeper):** Run `xattr -cr /Applications/"voice flow.app"` in Terminal, then launch normally.
- **Intel Mac vs. Apple Silicon (`arm64`):** The prebuilt `.dmg` targets Apple Silicon (`arm64`). Intel Macs can run from source via `ui/` using Direct Groq BYOK Cloud Mode (no `mlx-whisper` required).
- **Android says `App not installed` / package conflict:** This usually means a signature mismatch with a previously installed APK. Uninstall the older **voice flow** app first, then install the new `.apk`.
