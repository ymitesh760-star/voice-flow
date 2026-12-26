export interface LanguageOption {
  value: string;
  label: string;
}

export interface TranscriptEntry {
  id: string;
  text: string;
  language: string;
  latencyMs: number;
  createdAt: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: "auto", label: "Auto-detect" },
  { value: "hinglish", label: "Hinglish (Roman)" },
  { value: "hi", label: "Hindi (Devanagari)" },
  { value: "en", label: "English" },
  { value: "mr", label: "Marathi" },
  { value: "gu", label: "Gujarati" },
  { value: "bn", label: "Bengali" },
  { value: "ta", label: "Tamil" },
  { value: "te", label: "Telugu" },
  { value: "kn", label: "Kannada" },
  { value: "ml", label: "Malayalam" },
  { value: "pa", label: "Punjabi" },
  { value: "ur", label: "Urdu" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ar", label: "Arabic" },
  { value: "ja", label: "Japanese" },
  { value: "ko", label: "Korean" },
  { value: "zh", label: "Chinese" },
];
