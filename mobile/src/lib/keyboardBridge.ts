import { Linking, NativeModules, Platform } from "react-native";

const { VoiceFlowPrefs } = NativeModules;

export function getKeyboardDiagnostics(): {
  hasModule: boolean;
  methods: string[];
} {
  if (!VoiceFlowPrefs) return { hasModule: false, methods: [] };
  return {
    hasModule: true,
    methods: Object.keys(VoiceFlowPrefs).sort(),
  };
}

export async function syncKeyboardSettings(
  apiKey: string,
  language: string,
  outputMode: "auto_paste" | "copy_only" = "auto_paste",
  cleanPunctuation = true
): Promise<{ synced: boolean; error?: string }> {
  if (Platform.OS !== "android") return { synced: false, error: "Not Android" };
  if (!VoiceFlowPrefs?.syncSettings) {
    const msg = "Native VoiceFlowPrefs module not linked in this build.";
    console.warn("[voice-flow]", msg);
    return { synced: false, error: msg };
  }
  try {
    await VoiceFlowPrefs.syncSettings(
      apiKey.trim(),
      language.trim() || "auto"
    );
    if (VoiceFlowPrefs?.syncOutputPrefs) {
      await VoiceFlowPrefs.syncOutputPrefs(outputMode, cleanPunctuation);
    }
    console.log("[voice-flow] synced settings to Android keyboard SharedPreferences");
    return { synced: true };
  } catch (err: any) {
    const msg = err?.message || "Failed to sync keyboard settings.";
    console.error("[voice-flow] syncKeyboardSettings error:", err);
    return { synced: false, error: msg };
  }
}

export async function syncHoldToTalk(enabled: boolean): Promise<void> {
  if (Platform.OS !== "android" || !VoiceFlowPrefs?.syncHoldToTalk) return;
  try {
    await VoiceFlowPrefs.syncHoldToTalk(Boolean(enabled));
  } catch (err) {
    console.warn("[voice-flow] syncHoldToTalk error:", err);
  }
}

export async function openKeyboardSettings(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    if (VoiceFlowPrefs?.openInputMethodSettings) {
      await VoiceFlowPrefs.openInputMethodSettings();
      return;
    }
    await Linking.sendIntent("android.settings.INPUT_METHOD_SETTINGS");
  } catch (err) {
    console.error("[voice-flow] openKeyboardSettings error:", err);
    await Linking.openSettings().catch(() => {});
  }
}
