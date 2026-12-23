# voice flow

100% free, local-first AI voice-to-text dictation app with optional BYOK Groq Whisper cloud speed across macOS, Windows, and Android.

## Downloads

| Platform | Download | Notes |
| --- | --- | --- |
| **macOS** (Apple Silicon) | [Download `.dmg`](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.0.0/voice.flow-0.1.0-arm64.dmg) | `arm64` · offline `mlx-whisper` + Groq BYOK |
| **Windows** (x64) | [Download `.exe`](https://github.com/ymitesh760-star/voice-flow/releases/tag/v1.0.0) | Download the `.exe` installer from Assets |
| **Android** (`.apk`) | [Download `.apk`](https://expo.dev/accounts/miteshhh_75/projects/voice-flow/builds/974abdb2-9d36-49d8-8860-0e8e6c93a867) | Direct install · floating mic bubble + IME keyboard |

See **[All Releases](https://github.com/ymitesh760-star/voice-flow/releases/latest)** for the latest desktop builds.

### Quick Start

1. **Install** the app from the table above.
2. **Paste your free Groq API key** from [console.groq.com/keys](https://console.groq.com/keys) inside Settings *(or use offline `mlx-whisper` on Apple Silicon Macs with zero key needed)* — then press **`Option + Space`** (`Alt + Space` on Windows) anywhere to dictate and auto-paste.

### Android Setup (BYOK & Floating Bubble)

1. Open **voice flow → Settings**, paste your free Groq API key from [console.groq.com/keys](https://console.groq.com/keys), and tap **Save Key** → **Test Key**.
2. Tap **Enable Floating Bubble** and allow **Display over other apps** in Android Settings, then return and tap **Start Floating Bubble** (drag to either edge; tap to record/stop; long-press while recording to discard).
3. *(Optional)* Tap **Auto-Paste** to enable the **voice flow Auto-Paste** Accessibility service for direct insertion into WhatsApp, Instagram, and Notes — otherwise transcripts are automatically copied to your clipboard.
4. *(Optional)* Tap **Enable Voice Flow Keyboard** to add the native voice IME keyboard and switch anytime using the globe icon (`🌐`).

---

## Development

### 1. Start the Python Engine
```bash
cd engine
source venv/bin/activate
uvicorn main:app --host 127.0.0.1 --port 8765
```

### 2. Start the Electron App
In a second terminal:
```bash
cd ui
npm install
npm run electron:dev
```

### 3. Build Android APK (Expo / EAS)
```bash
cd mobile
npm install
npx eas-cli build -p android --profile preview
```
