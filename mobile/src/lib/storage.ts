import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { TranscriptEntry } from "../types";

const GROQ_KEY_STORE = "voice_flow_groq_api_key";
const LANGUAGE_KEY = "voice_flow_language";
const HISTORY_KEY = "voice_flow_history";
const OUTPUT_MODE_KEY = "voice_flow_output_mode";
const CLEAN_PUNCT_KEY = "voice_flow_clean_punctuation";
const THEME_MODE_KEY = "voice_flow_theme_mode";
const VOCAB_KEY = "voice_flow_custom_vocabulary";
const HOLD_TO_TALK_KEY = "voice_flow_hold_to_talk";

export const DEFAULT_VOCABULARY =
  "voice-flow, Groq, Whisper, Supabase, Vercel, Kharghar, Mumbai, Marathi, Hinglish";

export type OutputMode = "auto_paste" | "copy_only";
export type ThemeMode = "system" | "dark" | "light";

export async function getGroqApiKey(): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(GROQ_KEY_STORE)) || "";
  } catch {
    return (await AsyncStorage.getItem(GROQ_KEY_STORE)) || "";
  }
}

export async function setGroqApiKey(key: string): Promise<void> {
  const clean = key.trim();
  try {
    if (clean) {
      await SecureStore.setItemAsync(GROQ_KEY_STORE, clean);
    } else {
      await SecureStore.deleteItemAsync(GROQ_KEY_STORE);
    }
  } catch {
    if (clean) {
      await AsyncStorage.setItem(GROQ_KEY_STORE, clean);
    } else {
      await AsyncStorage.removeItem(GROQ_KEY_STORE);
    }
  }
}

export async function getSavedLanguage(): Promise<string> {
  const saved = (await AsyncStorage.getItem(LANGUAGE_KEY)) || "auto";
  // Automatically migrate legacy Hindi selection to Roman Hinglish
  if (saved === "hi" || saved === "hindi") {
    await AsyncStorage.setItem(LANGUAGE_KEY, "hinglish");
    return "hinglish";
  }
  return saved;
}

export async function setSavedLanguage(lang: string): Promise<void> {
  await AsyncStorage.setItem(LANGUAGE_KEY, lang);
}

export async function getHistory(): Promise<TranscriptEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveHistory(items: TranscriptEntry[]): Promise<void> {
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 100)));
}

export async function getOutputMode(): Promise<OutputMode> {
  const val = await AsyncStorage.getItem(OUTPUT_MODE_KEY);
  return val === "copy_only" ? "copy_only" : "auto_paste";
}

export async function setOutputMode(mode: OutputMode): Promise<void> {
  await AsyncStorage.setItem(OUTPUT_MODE_KEY, mode);
}

export async function getCleanPunctuation(): Promise<boolean> {
  const val = await AsyncStorage.getItem(CLEAN_PUNCT_KEY);
  return val === null ? true : val === "true";
}

export async function setCleanPunctuation(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(CLEAN_PUNCT_KEY, String(enabled));
}

export async function getThemeMode(): Promise<ThemeMode> {
  const val = await AsyncStorage.getItem(THEME_MODE_KEY);
  if (val === "dark" || val === "light" || val === "system") return val;
  return "system";
}

export async function setThemeMode(mode: ThemeMode): Promise<void> {
  await AsyncStorage.setItem(THEME_MODE_KEY, mode);
}

export async function getCustomVocabulary(): Promise<string> {
  const val = await AsyncStorage.getItem(VOCAB_KEY);
  return val !== null ? val : DEFAULT_VOCABULARY;
}

export async function setCustomVocabulary(vocab: string): Promise<void> {
  await AsyncStorage.setItem(VOCAB_KEY, vocab.trim());
}

export async function getHoldToTalkEnabled(): Promise<boolean> {
  const val = await AsyncStorage.getItem(HOLD_TO_TALK_KEY);
  return val === "true";
}

export async function setHoldToTalkEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(HOLD_TO_TALK_KEY, String(enabled));
}
