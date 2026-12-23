# voice flow

100% free, local-first AI voice-to-text dictation app with optional BYOK Groq Whisper cloud speed.

## Download (No Code Required)

Grab the latest prebuilt installer from **[GitHub Releases](https://github.com/ymitesh760-star/voice-flow/releases/latest)**:

- **macOS (Apple Silicon):** `.dmg` (`arm64`)
- **Windows:** `.exe` (`x64`)
- **Android:** `.apk` *(Coming Soon)*

### Quick Start

1. **Install** the app from the release above.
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
