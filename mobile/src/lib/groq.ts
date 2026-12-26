const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const GROQ_MODEL = "whisper-large-v3-turbo";

const SILENCE_HALLUCINATIONS = new Set([
  "thank you",
  "thank you.",
  "thanks for watching",
  "thanks for watching.",
  "thank you for watching",
  "thank you for watching.",
  "you",
  "you.",
  "bye",
  "bye.",
  "...",
  ".",
]);

function isLikelyHallucination(data: any, rawText: string): boolean {
  const cleaned = rawText.trim().toLowerCase();
  if (!cleaned) return true;

  const segments = Array.isArray(data?.segments) ? data.segments : [];
  if (segments.length > 0) {
    let totalNoSpeech = 0;
    let totalLogProb = 0;
    let maxCompression = 0;
    for (const seg of segments) {
      totalNoSpeech += Number(seg?.no_speech_prob ?? 0);
      totalLogProb += Number(seg?.avg_logprob ?? 0);
      const comp = Number(seg?.compression_ratio ?? 0);
      if (comp > maxCompression) maxCompression = comp;
    }
    const avgNoSpeech = totalNoSpeech / segments.length;
    const avgLogProb = totalLogProb / segments.length;

    if (maxCompression > 2.4) return true;
    if (avgNoSpeech > 0.65 && avgLogProb < -1.0) return true;
    // Pillar 2 low-confidence guard: avoid forcing a wrong script on ambiguous audio
    if (avgNoSpeech > 0.55 && avgLogProb < -0.85) return true;
    if (avgNoSpeech > 0.5 && SILENCE_HALLUCINATIONS.has(cleaned)) return true;
  }

  return false;
}

const MARATHI_MARKERS = [
  "आहे",
  "आहेत",
  "नाही",
  "माझे",
  "माझं",
  "माझा",
  "तुझे",
  "तुझं",
  "मला",
  "तुला",
  "आणि",
  "पण",
  "कसं",
  "कसा",
  "कशी",
  "ळ",
];

function hasMarathiMarkers(text: string): boolean {
  return MARATHI_MARKERS.some((marker) => text.includes(marker));
}

export async function testGroqKey(
  apiKey: string
): Promise<{ valid: boolean; message: string; latencyMs: number }> {
  const key = apiKey.trim();
  if (!key) return { valid: false, message: "Enter your Groq API key", latencyMs: 0 };

  const start = Date.now();
  try {
    const res = await fetch(GROQ_MODELS_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
    });
    const latencyMs = Date.now() - start;
    if (res.ok) return { valid: true, message: `Verified · ${latencyMs} ms`, latencyMs };
    if (res.status === 401 || res.status === 403) {
      return { valid: false, message: "Invalid API key", latencyMs };
    }
    return { valid: false, message: `HTTP ${res.status}`, latencyMs };
  } catch (err: any) {
    return {
      valid: false,
      message: err?.message || "Network error",
      latencyMs: Date.now() - start,
    };
  }
}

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
  [/\bitm\s+skills\s+university\b/gi, "ITM Skills University"],
];

function transliterateDevanagariToRoman(input: string): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(input);
  let out = input;
  if (hasDevanagari) {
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

function formatDetectedLabel(groqLang: string, hadDevanagari: boolean): string {
  const l = (groqLang || "").trim().toLowerCase();
  if (l === "german" || l === "de") return "DE";
  if (l === "marathi" || l === "mr") return "MR";
  if (l === "hindi" || l === "hi" || hadDevanagari) return "Hinglish";
  if (l === "english" || l === "en") return "EN";
  if (l === "spanish" || l === "es") return "ES";
  if (l === "french" || l === "fr") return "FR";
  if (l) return l.slice(0, 2).toUpperCase();
  return "EN";
}

function applyProperCasing(input: string): string {
  let out = input;
  for (const [pattern, replacement] of PROPER_NOUN_CASING) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function sanitizePromptVocabulary(raw?: string, maxTerms = 14): string {
  if (!raw || !raw.trim()) return "";
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]+/)) {
    const clean = part.trim();
    if (!clean || clean.length > 40) continue;
    const key = clean.toLowerCase();
    // Anti-drift guard: never re-introduce removed "Hindi" label into prompt
    if (key === "hindi" || key === "hi" || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxTerms) break;
  }
  return out.join(", ");
}

export async function transcribeWithGroq(params: {
  uri: string;
  apiKey: string;
  language: string;
  vocabulary?: string;
}): Promise<{ text: string; latencyMs: number; detectedLanguage: string }> {
  const key = params.apiKey.trim();
  if (!key) {
    throw new Error("Add your free Groq API key in Settings first.");
  }

  const normalizedUri = params.uri.startsWith("file://")
    ? params.uri
    : `file://${params.uri}`;

  const rawLang = (params.language || "auto").trim().toLowerCase();
  const isAuto = rawLang === "auto";
  const isHinglish = rawLang === "hinglish";
  const isHindiDevanagari = rawLang === "hi" || rawLang === "hindi";

  const form = new FormData();
  form.append("file", {
    uri: normalizedUri,
    name: "recording.m4a",
    type: "audio/m4a",
  } as any);
  form.append("model", GROQ_MODEL);
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");

  const boundedPrompt = sanitizePromptVocabulary(params.vocabulary, 14);
  if (isHinglish) {
    // Route Hinglish under the hood using Hindi acoustic model + bounded vocabulary hints
    form.append("language", "hi");
    if (boundedPrompt) {
      form.append("prompt", boundedPrompt);
    }
  } else if (isHindiDevanagari) {
    // Explicit Hindi: keep proper Devanagari script (no Roman transliteration)
    form.append("language", "hi");
  } else if (!isAuto) {
    form.append("language", rawLang);
    // Skip English bias prompt on German/Marathi/non-English languages
    if (rawLang === "en" && boundedPrompt) {
      form.append("prompt", boundedPrompt);
    }
  }
  // When isAuto === true: omit both `language` and `prompt` so Whisper auto-detects
  // German, Marathi, English, and Hinglish without English bias.

  const start = Date.now();
  let res: Response | null = null;
  let lastErr: any = null;

  // Lightweight 1-retry backoff only for transient network / 5xx errors
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(GROQ_TRANSCRIBE_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
        },
        body: form,
      });
      if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
    }
  }

  if (!res) {
    throw new Error(lastErr?.message || "Network error contacting Groq.");
  }

  const latencyMs = Date.now() - start;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let detail = errText;
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.error?.message || errText;
    } catch {
      // keep raw text
    }
    console.error("[voice-flow] Groq transcribe failed:", res.status, detail);
    throw new Error(detail || `Groq API error (${res.status})`);
  }

  const data = await res.json();
  const rawText = String(data?.text || "").trim();
  if (isLikelyHallucination(data, rawText)) {
    return { text: "", latencyMs, detectedLanguage: "" };
  }
  const groqDetected = String(data?.language || "").trim().toLowerCase();
  const hasDevanagari = /[\u0900-\u097F]/.test(rawText);

  let finalText = rawText;
  let detectedLanguage = formatDetectedLabel(groqDetected, hasDevanagari);

  if (isHinglish) {
    finalText = transliterateDevanagariToRoman(rawText);
    detectedLanguage = "Hinglish";
  } else if (isHindiDevanagari) {
    // Preserve proper Devanagari Hindi output
    finalText = rawText;
    detectedLanguage = "HI";
  } else if (isAuto) {
    if (groqDetected === "german" || groqDetected === "de") {
      // Keep German untouched
      finalText = rawText;
      detectedLanguage = "DE";
    } else if (groqDetected === "marathi" || groqDetected === "mr" || hasMarathiMarkers(rawText)) {
      // Keep Marathi clean and intact (even if Whisper labeled it as Hindi)
      finalText = rawText;
      detectedLanguage = "MR";
    } else if (groqDetected === "hindi" || groqDetected === "hi" || hasDevanagari) {
      // Hindi / code-switched Hinglish -> Roman Hinglish preserving English/tech terms
      finalText = transliterateDevanagariToRoman(rawText);
      detectedLanguage = "Hinglish";
    } else {
      finalText = applyProperCasing(rawText);
      detectedLanguage = formatDetectedLabel(groqDetected, false);
    }
  } else if (rawLang === "en") {
    finalText = applyProperCasing(rawText);
    detectedLanguage = "EN";
  } else if (rawLang === "mr") {
    detectedLanguage = "MR";
  }

  console.log(
    `[voice-flow] engine=groq-whisper detected_lang=${detectedLanguage || "none"} latency_ms=${latencyMs}`
  );

  return {
    text: finalText,
    latencyMs,
    detectedLanguage,
  };
}
