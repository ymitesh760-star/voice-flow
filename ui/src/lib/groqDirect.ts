import type {
  DictionaryEntry,
  GroqTestResult,
  PolishMode,
  StatsSummary,
  TranscriptItem,
} from "../types";

export const GROQ_KEY_STORAGE = "voice_flow_groq_api_key";
export const GROQ_VERIFIED_STORAGE = "voice_flow_groq_verified";
export const LOCAL_HISTORY_STORAGE = "voice_flow_local_history";

const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_MODEL = "whisper-large-v3-turbo";

const DEVANAGARI_MAP: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "अं": "an", "अः": "ah",
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "ळ": "l", "क्ष": "ksh", "ज्ञ": "gy", "त्र": "tr",
  "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ँ": "n", "ः": "h",
  "्": "", "।": ".", "़": "",
};

const PROPER_NOUN_CASING: [RegExp, string][] = [
  [/\bvoice[- ]?flow\b/gi, "Voice Flow"],
  [/\bgroq\b/gi, "Groq"],
  [/\bwhisper\b/gi, "Whisper"],
  [/\bsupabase\b/gi, "Supabase"],
  [/\bvercel\b/gi, "Vercel"],
  [/\bkharghar\b/gi, "Kharghar"],
  [/\bmumbai\b/gi, "Mumbai"],
];

function transliterateToRoman(input: string): string {
  let out = input;
  if (/[\u0900-\u097F]/.test(input)) {
    let roman = "";
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      roman += DEVANAGARI_MAP[ch] !== undefined ? DEVANAGARI_MAP[ch] : ch;
    }
    out = roman.replace(/\s+/g, " ").trim();
  }
  for (const [pattern, replacement] of PROPER_NOUN_CASING) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function getLocalGroqKey(): string {
  try {
    return (localStorage.getItem(GROQ_KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

export function setLocalGroqKey(key: string): void {
  const clean = key.trim();
  try {
    if (clean) {
      localStorage.setItem(GROQ_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(GROQ_KEY_STORAGE);
      localStorage.removeItem(GROQ_VERIFIED_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export function getLocalGroqVerified(): boolean {
  try {
    return localStorage.getItem(GROQ_VERIFIED_STORAGE) === "true" && Boolean(getLocalGroqKey());
  } catch {
    return false;
  }
}

export function setLocalGroqVerified(verified: boolean): void {
  try {
    localStorage.setItem(GROQ_VERIFIED_STORAGE, String(verified));
  } catch {
    // ignore
  }
}

export function maskApiKey(key: string): string {
  const s = key.trim();
  if (!s) return "";
  if (s.length <= 8) return "•".repeat(s.length);
  return `${s.slice(0, 4)}${"•".repeat(12)}${s.slice(-4)}`;
}

export function loadLocalHistory(query = ""): {
  items: TranscriptItem[];
  stats: StatsSummary;
} {
  let all: TranscriptItem[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_STORAGE);
    all = raw ? JSON.parse(raw) : [];
  } catch {
    all = [];
  }
  const q = query.trim().toLowerCase();
  const items = q
    ? all.filter(
        (it) =>
          it.polished_text.toLowerCase().includes(q) ||
          it.raw_text.toLowerCase().includes(q)
      )
    : all;

  const totalWords = all.reduce((acc, it) => acc + (it.word_count || 0), 0);
  const totalDurMs = all.reduce((acc, it) => acc + (it.duration_ms || 0), 0);
  const wpmSamples = all.filter((it) => it.wpm > 0).map((it) => it.wpm);
  const avgWpm = wpmSamples.length
    ? wpmSamples.reduce((a, b) => a + b, 0) / wpmSamples.length
    : 0;
  const latSamples = all.slice(0, 5).map((it) => it.processing_time_ms).filter((v) => v > 0);
  const avgLat = latSamples.length
    ? latSamples.reduce((a, b) => a + b, 0) / latSamples.length
    : 0;

  return {
    items,
    stats: {
      total_transcripts: all.length,
      total_words: totalWords,
      total_duration_ms: totalDurMs,
      time_saved_mins: Math.max(0, Number(((totalWords / 40) - (totalDurMs / 60000)).toFixed(1))),
      avg_wpm: Number(avgWpm.toFixed(1)),
      avg_latency_ms: Number(avgLat.toFixed(1)),
    },
  };
}

export function saveLocalHistoryItem(item: TranscriptItem): void {
  const { items } = loadLocalHistory("");
  const next = [item, ...items].slice(0, 150);
  try {
    localStorage.setItem(LOCAL_HISTORY_STORAGE, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function deleteLocalHistoryItem(id: number): StatsSummary {
  const { items } = loadLocalHistory("");
  const next = items.filter((it) => it.id !== id);
  try {
    localStorage.setItem(LOCAL_HISTORY_STORAGE, JSON.stringify(next));
  } catch {
    // ignore
  }
  return loadLocalHistory("").stats;
}

export async function testGroqKeyDirect(apiKey: string): Promise<GroqTestResult> {
  const key = apiKey.trim() || getLocalGroqKey();
  if (!key) {
    return { valid: false, message: "Enter your Groq API key.", latency_ms: 0 };
  }

  const start = performance.now();
  try {
    const res = await fetch(GROQ_MODELS_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
    });
    const latency_ms = Math.round(performance.now() - start);
    if (res.ok) {
      setLocalGroqVerified(true);
      return { valid: true, message: "Groq API key verified.", latency_ms };
    }
    setLocalGroqVerified(false);
    if (res.status === 401 || res.status === 403) {
      return { valid: false, message: "Invalid Groq API key.", latency_ms };
    }
    return { valid: false, message: `Groq returned HTTP ${res.status}.`, latency_ms };
  } catch (err: any) {
    const latency_ms = Math.round(performance.now() - start);
    return {
      valid: false,
      message: err?.message || "Network error contacting Groq.",
      latency_ms,
    };
  }
}

export async function transcribeWithGroqDirect(params: {
  blob: Blob;
  apiKey: string;
  language?: string;
  mode: PolishMode;
  durationMs: number;
  customTerms?: DictionaryEntry[];
}): Promise<TranscriptItem> {
  const key = params.apiKey.trim() || getLocalGroqKey();
  if (!key) {
    throw new Error("Add your free Groq API key in Settings first.");
  }

  const mimeType = (params.blob.type || "audio/webm").split(";")[0] || "audio/webm";
  const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("ogg") ? "ogg" : "webm";
  const buf = await params.blob.arrayBuffer();
  const file = new File([buf], `dictation.${ext}`, { type: mimeType });

  const rawLang = (params.language || "auto").trim().toLowerCase();
  const isAuto = rawLang === "auto";
  const isHinglish = rawLang === "hinglish" || rawLang === "hi" || rawLang === "hindi";

  const form = new FormData();
  form.append("file", file, file.name);
  form.append("model", GROQ_MODEL);
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");

  if (isHinglish) {
    form.append("language", "hi");
  } else if (!isAuto) {
    form.append("language", rawLang.startsWith("en-") ? "en" : rawLang);
    if (rawLang.startsWith("en") && params.customTerms?.length) {
      const prompt = params.customTerms
        .map((t) => t.replacement)
        .filter((s) => s && s.toLowerCase() !== "hindi" && s.toLowerCase() !== "hi")
        .slice(0, 14)
        .join(", ");
      if (prompt) form.append("prompt", prompt);
    }
  }

  const start = performance.now();
  const res = await fetch(GROQ_TRANSCRIBE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  const processing_time_ms = Math.round(performance.now() - start);

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Groq API error (${res.status})`);
  }

  const data = await res.json();
  const rawText = String(data?.text || "").trim();
  const detected = String(data?.language || "").toLowerCase();

  let polished = rawText;
  if (isHinglish || (isAuto && (detected === "hindi" || detected === "hi"))) {
    polished = transliterateToRoman(rawText);
  } else {
    for (const [pattern, replacement] of PROPER_NOUN_CASING) {
      polished = polished.replace(pattern, replacement);
    }
  }

  const words = polished.split(/\s+/).filter(Boolean).length;
  const wpm = params.durationMs > 0 ? Number(((words / (params.durationMs / 60000))).toFixed(1)) : 0;

  const item: TranscriptItem = {
    id: Date.now(),
    raw_text: rawText,
    polished_text: polished,
    mode: params.mode,
    duration_ms: Math.round(params.durationMs),
    processing_time_ms,
    word_count: words,
    wpm,
    engine_used: "groq-whisper-direct",
    created_at: new Date().toISOString(),
  };

  if (polished) {
    saveLocalHistoryItem(item);
  }

  return item;
}
