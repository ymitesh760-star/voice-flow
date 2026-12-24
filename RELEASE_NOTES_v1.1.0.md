# Voice Flow v1.1.0 (ASR Research Pillars 1–4)

- **Pillar 1 (VAD & Silence Gating):** Pre-upload duration/amplitude gate, `verbose_json` confidence guard, and low-energy hallucination filter.
- **Pillar 2 (Language Confidence Routing):** Removed Hindi selector (migrated to Hinglish); Auto mode routes German, Marathi, English, and Roman Hinglish cleanly.
- **Pillar 3 (Smart Prompt Conditioning):** Bounded 14-term vocabulary guard with drift protection on non-English/German audio.
- **Pillar 4 (Parity & Telemetry):** Aligned `mlx-whisper` and Groq `whisper-large-v3-turbo` with 1-retry 480ms transient backoff and zero-secret `[voice-flow]` telemetry logs.

## Android APK Note
EAS Free Android build quota resets on **Jan 1, 2027** (or build locally once Android SDK is installed) to attach the updated APK alongside existing `.dmg` and `.exe` assets.
