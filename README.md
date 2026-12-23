# voice flow

100% free, local-first AI voice-to-text dictation app with optional BYOK Groq Whisper cloud speed.

## Download (No Code Required)

| Platform | Download | Notes |
| --- | --- | --- |
| **macOS** (Apple Silicon) | [Download `.dmg`](https://github.com/ymitesh760-star/voice-flow/releases/download/v1.0.0/voice.flow-0.1.0-arm64.dmg) | `arm64` · offline `mlx-whisper` + Groq BYOK |
| **Windows** (x64) | [Download `.exe`](https://github.com/ymitesh760-star/voice-flow/releases/tag/v1.0.0) | Download the `.exe` installer from Assets |
| **Android** (`.apk`) | Coming Soon | — |

See **[All Releases](https://github.com/ymitesh760-star/voice-flow/releases/latest)** for the latest builds.

### Quick Start

1. **Install** the app from the table above.
2. **Paste your free Groq API key** from [console.groq.com/keys](https://console.groq.com/keys) inside Settings *(or use offline `mlx-whisper` on Apple Silicon Macs with zero key needed)* — then press **`Option + Space`** (`Alt + Space` on Windows) anywhere to dictate and auto-paste.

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
