import type {
  DictionaryEntry,
  EngineHealth,
  EngineSettings,
  GroqTestResult,
  PolishMode,
  PolishResult,
  StatsSummary,
  TranscriptItem,
  TranscriptionEngine,
} from "../types";
import {
  deleteLocalHistoryItem,
  getLocalGroqKey,
  loadLocalHistory,
  maskApiKey,
  testGroqKeyDirect,
  transcribeWithGroqDirect,
} from "./groqDirect";

export const ENGINE_URL = "http://127.0.0.1:8765";

export async function fetchHealth(): Promise<EngineHealth> {
  const res = await fetch(`${ENGINE_URL}/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function fetchEngineSettings(): Promise<EngineSettings> {
  const localKey = getLocalGroqKey();
  try {
    const res = await fetch(`${ENGINE_URL}/settings`);
    if (!res.ok) throw new Error(`Failed to fetch settings (${res.status})`);
    return await res.json();
  } catch {
    return {
      transcription_engine: localKey ? "groq" : "local",
      has_groq_key: Boolean(localKey),
      groq_key_masked: maskApiKey(localKey),
      language: localStorage.getItem("voice_flow_language") || "auto",
    };
  }
}

export async function saveEngineSettings(payload: {
  transcription_engine?: TranscriptionEngine;
  groq_api_key?: string;
  language?: string;
}): Promise<EngineSettings> {
  const localKey = payload.groq_api_key !== undefined ? payload.groq_api_key : getLocalGroqKey();
  try {
    const res = await fetch(`${ENGINE_URL}/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Failed to save settings (${res.status})`);
    return await res.json();
  } catch {
    return {
      transcription_engine: payload.transcription_engine || (localKey ? "groq" : "local"),
      has_groq_key: Boolean(localKey),
      groq_key_masked: maskApiKey(localKey),
      language: payload.language || localStorage.getItem("voice_flow_language") || "auto",
    };
  }
}

export async function testGroqKeyApi(apiKey?: string): Promise<GroqTestResult> {
  // Always verify directly against Groq API so packaged apps work with zero :8765 dependency
  return testGroqKeyDirect(apiKey || getLocalGroqKey());
}

export async function fetchHistory(
  query = ""
): Promise<{ items: TranscriptItem[]; stats: StatsSummary }> {
  try {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    const url = `${ENGINE_URL}/history${params.toString() ? `?${params}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch history (${res.status})`);
    return await res.json();
  } catch {
    return loadLocalHistory(query);
  }
}

export async function deleteHistoryItem(
  id: number
): Promise<{ deleted: boolean; stats: StatsSummary }> {
  try {
    const res = await fetch(`${ENGINE_URL}/history/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error(`Failed to delete item (${res.status})`);
    return await res.json();
  } catch {
    return { deleted: true, stats: deleteLocalHistoryItem(id) };
  }
}

export async function transcribeAudio(params: {
  blob: Blob;
  mode: PolishMode;
  durationMs: number;
  language?: string;
  engineMode?: TranscriptionEngine;
  groqApiKey?: string;
  customTerms?: DictionaryEntry[];
  fallbackText?: string;
  autoPaste?: boolean;
}): Promise<TranscriptItem> {
  if (!params.blob || params.blob.size === 0) {
    throw new Error("Mic empty: no audio bytes captured.");
  }

  // Convert Blob -> ArrayBuffer -> File with known byte length
  // so Chromium/Electron never uses a chunked data pipe (Error: -2).
  const mimeType = (params.blob.type || "audio/webm").split(";")[0] || "audio/webm";
  const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("ogg") ? "ogg" : "webm";
  const arrayBuffer = await params.blob.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error("Mic empty: audio buffer is 0 bytes.");
  }
  const file = new File([arrayBuffer], `dictation.${ext}`, { type: mimeType });

  const form = new FormData();
  form.append("file", file, file.name);
  form.append("mode", params.mode);
  form.append("duration_ms", String(Math.round(params.durationMs)));
  form.append("language", params.language || "auto");
  if (params.engineMode) {
    form.append("engine_mode", params.engineMode);
  }
  form.append("auto_paste", String(Boolean(params.autoPaste)));
  if (params.customTerms && params.customTerms.length > 0) {
    form.append("custom_terms", JSON.stringify(params.customTerms));
  }
  if (params.fallbackText && params.fallbackText.trim()) {
    form.append("fallback_text", params.fallbackText.trim());
  }

  const headers: Record<string, string> = {};
  if (params.groqApiKey && params.groqApiKey.trim()) {
    headers["X-Groq-Api-Key"] = params.groqApiKey.trim();
  }

  console.log("[voice-flow] uploading audio:", file.name, file.size, "bytes", {
    mode: params.mode,
    language: params.language || "en",
    engine: params.engineMode || "default",
  });

  const localKey = (params.groqApiKey || getLocalGroqKey()).trim();
  const useGroqDirect = params.engineMode === "groq" && Boolean(localKey);

  // If Groq Cloud BYOK is selected, call Groq directly from Electron/React
  if (useGroqDirect) {
    return transcribeWithGroqDirect({
      blob: params.blob,
      apiKey: localKey,
      language: params.language,
      mode: params.mode,
      durationMs: params.durationMs,
      customTerms: params.customTerms,
    });
  }

  try {
    const res = await fetch(`${ENGINE_URL}/transcribe`, {
      method: "POST",
      headers,
      body: form,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[voice-flow] /transcribe failed:", res.status, errText);
      throw new Error(errText || `Transcribe failed (${res.status})`);
    }
    const data: TranscriptItem = await res.json();
    console.log("[voice-flow] /transcribe ok:", data.processing_time_ms, "ms", data.polished_text);
    return data;
  } catch (err) {
    // Seamless fallback to direct Groq API when local :8765 engine is not running
    if (localKey) {
      return transcribeWithGroqDirect({
        blob: params.blob,
        apiKey: localKey,
        language: params.language,
        mode: params.mode,
        durationMs: params.durationMs,
        customTerms: params.customTerms,
      });
    }
    throw err;
  }
}

export async function pasteTextApi(
  text: string
): Promise<{ copied: boolean; pasted: boolean; error: string | null }> {
  const res = await fetch(`${ENGINE_URL}/paste`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, paste: true }),
  });
  if (!res.ok) throw new Error(`Paste failed (${res.status})`);
  return res.json();
}

export async function polishTextApi(
  text: string,
  mode: PolishMode,
  customTerms?: DictionaryEntry[]
): Promise<PolishResult> {
  const res = await fetch(`${ENGINE_URL}/polish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      mode,
      custom_terms: customTerms,
    }),
  });
  if (!res.ok) throw new Error(`Polish failed (${res.status})`);
  return res.json();
}

export async function fetchDictionary(): Promise<DictionaryEntry[]> {
  const res = await fetch(`${ENGINE_URL}/dictionary`);
  if (!res.ok) throw new Error(`Failed to load dictionary (${res.status})`);
  const data = await res.json();
  return data.items ?? [];
}

export async function addDictionaryWord(payload: {
  word: string;
  replacement: string;
  category: string;
}): Promise<DictionaryEntry> {
  const res = await fetch(`${ENGINE_URL}/dictionary`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to save word (${res.status})`);
  const data = await res.json();
  return data.item;
}

export async function deleteDictionaryWord(id: number): Promise<void> {
  const res = await fetch(`${ENGINE_URL}/dictionary/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Failed to remove word (${res.status})`);
}
