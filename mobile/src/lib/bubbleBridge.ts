import { Linking, NativeModules, PermissionsAndroid, Platform } from "react-native";

const { VoiceFlowBubble } = NativeModules;

export function getBubbleDiagnostics(): {
  hasModule: boolean;
  methods: string[];
} {
  if (!VoiceFlowBubble) return { hasModule: false, methods: [] };
  return {
    hasModule: true,
    methods: Object.keys(VoiceFlowBubble).sort(),
  };
}

export async function canDrawOverlays(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (!VoiceFlowBubble?.canDrawOverlays) {
    console.warn("[voice-flow] VoiceFlowBubble native module not linked.");
    return false;
  }
  return Boolean(await VoiceFlowBubble.canDrawOverlays());
}

export async function openOverlaySettings(): Promise<void> {
  if (Platform.OS !== "android") return;
  if (VoiceFlowBubble?.openOverlaySettings) {
    await VoiceFlowBubble.openOverlaySettings();
    return;
  }
  // Fallback when native module isn't linked yet
  try {
    await Linking.sendIntent("android.settings.action.MANAGE_OVERLAY_PERMISSION");
  } catch (err) {
    console.error("[voice-flow] openOverlaySettings fallback failed:", err);
    throw new Error(
      "Floating Bubble native module is not linked in this build. Please rebuild the APK."
    );
  }
}

export async function openAccessibilitySettings(): Promise<void> {
  if (Platform.OS !== "android") return;
  if (VoiceFlowBubble?.openAccessibilitySettings) {
    await VoiceFlowBubble.openAccessibilitySettings();
    return;
  }
  await Linking.sendIntent("android.settings.ACCESSIBILITY_SETTINGS");
}

export async function isAccessibilityEnabled(): Promise<boolean> {
  if (Platform.OS !== "android" || !VoiceFlowBubble?.isAccessibilityEnabled) return false;
  try {
    return Boolean(await VoiceFlowBubble.isAccessibilityEnabled());
  } catch {
    return false;
  }
}

export async function isBubbleRunning(): Promise<boolean> {
  if (Platform.OS !== "android" || !VoiceFlowBubble?.isBubbleRunning) return false;
  try {
    return Boolean(await VoiceFlowBubble.isBubbleRunning());
  } catch {
    return false;
  }
}

export async function requestNotificationPermissionIfNeeded(): Promise<void> {
  if (Platform.OS !== "android" || Platform.Version < 33) return;
  try {
    await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
  } catch {
    // Non-fatal
  }
}

export async function startBubble(): Promise<void> {
  if (Platform.OS !== "android" || !VoiceFlowBubble?.startBubble) {
    throw new Error("Rebuild APK to enable the native floating bubble.");
  }
  await requestNotificationPermissionIfNeeded();
  await VoiceFlowBubble.startBubble();
}

export async function stopBubble(): Promise<void> {
  if (Platform.OS !== "android" || !VoiceFlowBubble?.stopBubble) return;
  await VoiceFlowBubble.stopBubble();
}
