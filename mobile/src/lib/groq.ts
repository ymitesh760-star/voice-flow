const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const GROQ_MODEL = "whisper-large-v3-turbo";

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

export async function transcribeWithGroq(params: {
  uri: string;
  apiKey: string;
  language: string;
  vocabulary?: string;
}): Promise<{ text: string; latencyMs: number }> {
  const key = params.apiKey.trim();
  if (!key) {
    throw new Error("Add your free Groq API key in Settings first.");
  }

  const normalizedUri = params.uri.startsWith("file://")
    ? params.uri
    : `file://${params.uri}`;

  const form = new FormData();
  form.append("file", {
    uri: normalizedUri,
    name: "recording.m4a",
    type: "audio/m4a",
  } as any);
  form.append("model", GROQ_MODEL);
  form.append("response_format", "json");
  form.append("temperature", "0");

  // Omit language for auto/hinglish so Whisper detects & preserves native script (Devanagari/Latin)
  if (params.language && params.language !== "auto" && params.language !== "hinglish") {
    form.append("language", params.language);
  }
  // Only attach English custom vocabulary prompt when English is explicitly selected
  // so Marathi/Hindi/Auto-detect never bias toward English output.
  if (params.language === "en" && params.vocabulary && params.vocabulary.trim()) {
    form.append("prompt", params.vocabulary.trim());
  }

  const start = Date.now();
  const res = await fetch(GROQ_TRANSCRIBE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
    },
    body: form,
  });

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
  return {
    text: String(data?.text || "").trim(),
    latencyMs,
  };
}
