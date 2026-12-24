export type PolishMode = "casual" | "formal" | "code_prompt";

export type DictationPhase = "idle" | "listening" | "polishing" | "copied" | "error";

export type TranscriptionEngine = "local" | "groq";

export interface LanguageOption {
  value: string;
  label: string;
}

export interface LanguageGroup {
  group: string;
  options: LanguageOption[];
}

export const LANGUAGE_GROUPS: LanguageGroup[] = [
  {
    group: "Recommended",
    options: [
      { value: "auto", label: "Auto-detect" },
      { value: "en-IN", label: "English (India)" },
      { value: "en-US", label: "English (US)" },
      { value: "en-GB", label: "English (UK)" },
      { value: "hinglish", label: "Hinglish (Roman)" },
    ],
  },
  {
    group: "Indian Languages",
    options: [
      { value: "mr", label: "Marathi" },
      { value: "gu", label: "Gujarati" },
      { value: "bn", label: "Bengali" },
      { value: "ta", label: "Tamil" },
      { value: "te", label: "Telugu" },
      { value: "kn", label: "Kannada" },
      { value: "ml", label: "Malayalam" },
      { value: "pa", label: "Punjabi" },
      { value: "ur", label: "Urdu" },
    ],
  },
  {
    group: "Global Languages",
    options: [
      { value: "es", label: "Spanish" },
      { value: "fr", label: "French" },
      { value: "de", label: "German" },
      { value: "pt", label: "Portuguese" },
      { value: "it", label: "Italian" },
      { value: "nl", label: "Dutch" },
      { value: "ru", label: "Russian" },
      { value: "ar", label: "Arabic" },
      { value: "tr", label: "Turkish" },
      { value: "ja", label: "Japanese" },
      { value: "ko", label: "Korean" },
      { value: "zh", label: "Chinese" },
      { value: "id", label: "Indonesian" },
      { value: "vi", label: "Vietnamese" },
      { value: "th", label: "Thai" },
      { value: "pl", label: "Polish" },
      { value: "uk", label: "Ukrainian" },
    ],
  },
];

export interface EngineSettings {
  transcription_engine: TranscriptionEngine;
  has_groq_key: boolean;
  groq_key_masked: string;
  language?: string;
}

export interface GroqTestResult {
  valid: boolean;
  message: string;
  latency_ms: number;
}

export interface EngineHealth {
  status: string;
  engine: string;
  version: string;
  uptime_ms: number;
  total_transcripts: number;
  adapter: string;
  model_loaded: boolean;
  model_name: string | null;
  groq_model?: string;
  groq_available?: boolean;
  transcription_engine?: TranscriptionEngine;
  has_groq_key?: boolean;
  groq_key_masked?: string;
  apple_silicon: boolean;
  arch: string;
  system: string;
  chip: string;
  python_version: string;
  ffmpeg_available: boolean;
  message: string;
}

export interface TranscriptItem {
  id: number;
  raw_text: string;
  polished_text: string;
  mode: PolishMode;
  duration_ms: number;
  processing_time_ms: number;
  word_count: number;
  wpm: number;
  engine_used: string;
  created_at: string;
  removed_fillers?: number;
  copied?: boolean;
  pasted?: boolean;
  paste_error?: string | null;
  notice?: string | null;
}

export interface StatsSummary {
  total_transcripts: number;
  total_words: number;
  total_duration_ms: number;
  time_saved_mins: number;
  avg_wpm: number;
  avg_latency_ms: number;
}

export interface DictionaryEntry {
  id: number;
  word: string;
  replacement: string;
  category: string;
  created_at: string;
}

export interface PolishResult {
  raw_text: string;
  polished_text: string;
  mode: PolishMode;
  removed_fillers: number;
  word_count: number;
  processing_time_ms: number;
}

declare global {
  interface Window {
    voiceFlow?: {
      platform: string;
      isElectron: boolean;
      onToggleRecording: (cb: () => void) => () => void;
      onHotkeyTriggered: (cb: (payload: { hotkey: string }) => void) => () => void;
      onHistoryUpdated: (cb: () => void) => () => void;
      onSetLanguage?: (cb: (lang: string) => void) => () => void;
      onSetHoldToTalk?: (cb: (enabled: boolean) => void) => () => void;
      onNavigate?: (cb: (target: string) => void) => () => void;
      notifyHistoryUpdated: () => void;
      resizePill: (width: number, height: number) => void;
      setPillBusy: (busy: boolean) => void;
      openHub: () => void;
      togglePill: () => void;
      triggerDictation: () => void;
      setAlwaysOnTop: (enabled: boolean) => void;
      copyText: (text: string) => Promise<boolean>;
      minimizeWindow: () => void;
      closeWindow: () => void;
    };
  }
}
