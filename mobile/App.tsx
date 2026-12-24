import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Audio } from "expo-av";
import * as Clipboard from "expo-clipboard";
import { LANGUAGE_OPTIONS, type TranscriptEntry } from "./src/types";
import { testGroqKey, transcribeWithGroq } from "./src/lib/groq";
import {
  DEFAULT_VOCABULARY,
  getCleanPunctuation,
  getCustomVocabulary,
  getGroqApiKey,
  getHistory,
  getHoldToTalkEnabled,
  getOutputMode,
  getSavedLanguage,
  getThemeMode,
  saveHistory,
  setCleanPunctuation,
  setCustomVocabulary,
  setGroqApiKey,
  setHoldToTalkEnabled,
  setOutputMode,
  setSavedLanguage,
  setThemeMode,
  type OutputMode,
  type ThemeMode,
} from "./src/lib/storage";
import {
  getKeyboardDiagnostics,
  openKeyboardSettings,
  syncHoldToTalk,
  syncKeyboardSettings,
} from "./src/lib/keyboardBridge";
import {
  canDrawOverlays,
  getBubbleDiagnostics,
  isAccessibilityEnabled,
  isBubbleRunning,
  openAccessibilitySettings,
  openOverlaySettings,
  startBubble,
  stopBubble,
} from "./src/lib/bubbleBridge";

type TabId = "record" | "history" | "settings";

interface Palette {
  isDark: boolean;
  bg: string;
  card: string;
  well: string;
  border: string;
  borderViolet: string;
  borderCyan: string;
  text: string;
  muted: string;
  accent: string;
  accentAlt: string;
  primaryBg: string;
  primaryText: string;
  emerald: string;
  amber: string;
  dockBg: string;
  dockActive: string;
}

const DARK_PALETTE: Palette = {
  isDark: true,
  bg: "#07080C",
  card: "#10131C",
  well: "#171C28",
  border: "rgba(255,255,255,0.08)",
  borderViolet: "rgba(120,87,255,0.30)",
  borderCyan: "rgba(99,216,255,0.26)",
  text: "#F5F5F7",
  muted: "#8C93A5",
  accent: "#7857FF",
  accentAlt: "#63D8FF",
  primaryBg: "#F5F5F7",
  primaryText: "#07080C",
  emerald: "#22C55E",
  amber: "#F59E0B",
  dockBg: "#0D1018",
  dockActive: "#1A1F2E",
};

const LIGHT_PALETTE: Palette = {
  isDark: false,
  bg: "#F4F5F9",
  card: "#FFFFFF",
  well: "#ECEEF5",
  border: "rgba(11,14,23,0.09)",
  borderViolet: "rgba(91,61,245,0.28)",
  borderCyan: "rgba(8,145,178,0.28)",
  text: "#0B0E17",
  muted: "#5A6275",
  accent: "#5B3DF5",
  accentAlt: "#0891B2",
  primaryBg: "#0B0E17",
  primaryText: "#FFFFFF",
  emerald: "#16A34A",
  amber: "#D97706",
  dockBg: "#FFFFFF",
  dockActive: "#ECEEF5",
};

function formatClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function VoiceFlowApp() {
  const insets = useSafeAreaInsets();
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>("system");

  const theme: Palette = useMemo(() => {
    const useDark =
      themeMode === "system" ? systemScheme !== "light" : themeMode === "dark";
    return useDark ? DARK_PALETTE : LIGHT_PALETTE;
  }, [themeMode, systemScheme]);

  const [tab, setTab] = useState<TabId>("record");
  const [apiKey, setApiKey] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [language, setLanguage] = useState("auto");
  const [langModalOpen, setLangModalOpen] = useState(false);

  const [history, setHistory] = useState<TranscriptEntry[]>([]);
  const [latestText, setLatestText] = useState("");
  const [latestLatency, setLatestLatency] = useState<number | null>(null);
  const [detectedLangLabel, setDetectedLangLabel] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingKey, setTestingKey] = useState(false);

  const [overlayAllowed, setOverlayAllowed] = useState(false);
  const [bubbleActive, setBubbleActive] = useState(false);
  const [accessibilityOn, setAccessibilityOn] = useState(false);
  const [outputMode, setOutputModeState] = useState<OutputMode>("auto_paste");
  const [cleanPunct, setCleanPunctState] = useState(true);
  const [vocabulary, setVocabularyState] = useState(DEFAULT_VOCABULARY);
  const [holdToTalk, setHoldToTalkState] = useState(false);
  const [meterLevel, setMeterLevel] = useState(0);
  const [pendingRetryUri, setPendingRetryUri] = useState<string | null>(null);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingLockRef = useRef(false);
  const audioModeReadyRef = useRef(false);
  const recordingStartMsRef = useRef(0);
  const peakMeterRef = useRef(0);
  const meterSamplesRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Pre-warm audio mode once on mount so first tap starts recording immediately
    Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    })
      .then(() => {
        audioModeReadyRef.current = true;
      })
      .catch((err) => console.warn("[voice-flow] audio mode pre-warm:", err));

    (async () => {
      try {
        const [
          savedKey,
          savedLang,
          savedHist,
          savedOutMode,
          savedPunct,
          savedTheme,
          savedVocab,
          savedHold,
        ] = await Promise.all([
          getGroqApiKey(),
          getSavedLanguage(),
          getHistory(),
          getOutputMode(),
          getCleanPunctuation(),
          getThemeMode(),
          getCustomVocabulary(),
          getHoldToTalkEnabled(),
        ]);
        setApiKey(savedKey);
        setKeyInput(savedKey);
        setLanguage(savedLang);
        setHistory(savedHist);
        setOutputModeState(savedOutMode);
        setCleanPunctState(savedPunct);
        setThemeModeState(savedTheme);
        setVocabularyState(savedVocab);
        setHoldToTalkState(savedHold);
        syncKeyboardSettings(savedKey, savedLang, savedOutMode, savedPunct);
        syncHoldToTalk(savedHold);
        canDrawOverlays().then(setOverlayAllowed).catch(() => {});
        isBubbleRunning().then(setBubbleActive).catch(() => {});
        isAccessibilityEnabled().then(setAccessibilityOn).catch(() => {});
        if (savedHist[0]) {
          setLatestText(savedHist[0].text);
          setLatestLatency(savedHist[0].latencyMs);
        }
        if (!savedKey) {
          setTab("settings");
        }
      } catch (err) {
        console.error("[voice-flow] init error:", err);
      }
    })();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        canDrawOverlays()
          .then(setOverlayAllowed)
          .catch((err) => console.warn("[voice-flow] overlay check failed:", err));
        isBubbleRunning().then(setBubbleActive).catch(() => {});
        isAccessibilityEnabled().then(setAccessibilityOn).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (isRecording) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.18,
            duration: 650,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 650,
            useNativeDriver: true,
          }),
        ])
      );
      loop.start();
      return () => loop.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [isRecording, pulseAnim]);

  const activeLangLabel =
    LANGUAGE_OPTIONS.find((l) => l.value === language)?.label || "Auto-detect";

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleThemeChange = async (next: ThemeMode) => {
    setThemeModeState(next);
    await setThemeMode(next);
  };

  const handleSelectLanguage = async (val: string) => {
    setLanguage(val);
    setLangModalOpen(false);
    await setSavedLanguage(val);
    await syncKeyboardSettings(apiKey, val, outputMode, cleanPunct);
  };

  const handleToggleOutputMode = async (next: OutputMode) => {
    setOutputModeState(next);
    await setOutputMode(next);
    await syncKeyboardSettings(apiKey, language, next, cleanPunct);
  };

  const handleToggleCleanPunct = async () => {
    const next = !cleanPunct;
    setCleanPunctState(next);
    await setCleanPunctuation(next);
    await syncKeyboardSettings(apiKey, language, outputMode, next);
  };

  const handleSaveVocabulary = async (val: string) => {
    setVocabularyState(val);
    await setCustomVocabulary(val);
  };

  const handleToggleHoldToTalk = async () => {
    const next = !holdToTalk;
    setHoldToTalkState(next);
    await setHoldToTalkEnabled(next);
    await syncHoldToTalk(next);
  };

  const handleExportHistory = async (format: "json" | "md") => {
    if (history.length === 0) {
      Alert.alert("Nothing to Export", "Record a transcript first.");
      return;
    }
    const content =
      format === "json"
        ? JSON.stringify(history, null, 2)
        : history
            .map(
              (item) =>
                `- **${new Date(item.createdAt).toLocaleString()}** (${item.language}, ${item.latencyMs} ms)\n  ${item.text}`
            )
            .join("\n\n");
    await Share.share({
      title: format === "json" ? "voice-flow-history.json" : "voice-flow-history.md",
      message: content,
    }).catch((err) => console.warn("[voice-flow] export failed:", err));
  };

  const handleSaveKey = async () => {
    const clean = keyInput.trim();
    try {
      await setGroqApiKey(clean);
      const sync = await syncKeyboardSettings(clean, language, outputMode, cleanPunct);
      setApiKey(clean);
      if (!clean) {
        setKeyStatus({ ok: false, msg: "Key cleared" });
      } else if (sync.synced) {
        setKeyStatus({ ok: true, msg: "Saved & synced to keyboard" });
      } else {
        setKeyStatus({ ok: true, msg: "Saved in app (rebuild APK to sync keyboard)" });
      }
    } catch (err: any) {
      console.error("[voice-flow] save key error:", err);
      Alert.alert("Save Error", err?.message || "Could not save API key.");
    }
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyStatus(null);
    try {
      const res = await testGroqKey(keyInput.trim() || apiKey);
      setKeyStatus({ ok: res.valid, msg: res.message });
    } catch (err: any) {
      console.error("[voice-flow] test key error:", err);
      setKeyStatus({ ok: false, msg: err?.message || "Test failed" });
    } finally {
      setTestingKey(false);
    }
  };

  const handleCancelRecording = async () => {
    stopTimer();
    const rec = recordingRef.current;
    recordingRef.current = null;
    try {
      await rec?.stopAndUnloadAsync();
    } catch (err) {
      console.warn("[voice-flow] cancel cleanup:", err);
    } finally {
      setIsRecording(false);
      setElapsedSec(0);
      setStatusMsg("Discarded");
    }
  };

  const transcribeUri = async (uri: string) => {
    setIsTranscribing(true);
    setStatusMsg(null);
    try {
      const key = (apiKey || keyInput).trim();
      if (!key) {
        throw new Error("Add your free Groq API key in Settings first.");
      }
      console.log("[voice-flow] transcribing:", uri, "lang:", language);
      const result = await transcribeWithGroq({
        uri,
        apiKey: key,
        language,
        vocabulary,
      });
      setPendingRetryUri(null);
      setDetectedLangLabel(result.detectedLanguage);
      if (!result.text) {
        setStatusMsg("No speech detected.");
        return;
      }

      const entry: TranscriptEntry = {
        id: `${Date.now()}`,
        text: result.text,
        language: language === "auto" ? `auto·${result.detectedLanguage}` : language,
        latencyMs: result.latencyMs,
        createdAt: new Date().toISOString(),
      };
      const updated = [entry, ...history].slice(0, 100);
      setHistory(updated);
      setLatestText(result.text);
      setLatestLatency(result.latencyMs);
      await saveHistory(updated);
    } catch (err: any) {
      const msg = err?.message || "Transcription failed.";
      console.error("[voice-flow] transcribe error:", err);
      setPendingRetryUri(uri);
      setStatusMsg(msg);
      Alert.alert(
        "Saved for Retry",
        `${msg}\n\nYour audio is kept — tap "Retry last audio".`
      );
    } finally {
      setIsTranscribing(false);
      setIsRecording(false);
      setElapsedSec(0);
    }
  };

  const handlePressIn = () => {
    Animated.spring(pressScale, {
      toValue: 0.95,
      useNativeDriver: true,
      speed: 40,
      bounciness: 6,
    }).start();
    if (holdToTalk && !isRecording && !isTranscribing) {
      handleToggleRecord();
    }
  };

  const handlePressOut = () => {
    Animated.spring(pressScale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 8,
    }).start();
    if (holdToTalk && isRecording && !isTranscribing) {
      handleToggleRecord();
    }
  };

  const handleToggleRecord = async () => {
    if (recordingLockRef.current || isTranscribing) return;
    recordingLockRef.current = true;
    setStatusMsg(null);

    const activeKey = (apiKey || keyInput).trim();
    if (!activeKey) {
      recordingLockRef.current = false;
      const msg = "Add your free Groq API key in Settings first.";
      setStatusMsg(msg);
      Alert.alert("API Key Required", msg);
      setTab("settings");
      return;
    }

    if (isRecording) {
      stopTimer();
      const rec = recordingRef.current;
      recordingRef.current = null;
      const durationMs = Date.now() - recordingStartMsRef.current;
      const peak = peakMeterRef.current;
      const samples = meterSamplesRef.current;
      setIsRecording(false);
      setMeterLevel(0);
      try {
        if (!rec) throw new Error("No active recording found.");
        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        if (!uri) throw new Error("No audio recorded.");
        // Pre-upload VAD / silence gate: skip ultra-short (<350ms) or silent captures
        if (durationMs < 350 || (samples >= 3 && peak < 0.05)) {
          setStatusMsg("No speech detected");
          return;
        }
        await transcribeUri(uri);
      } catch (err: any) {
        const msg = err?.message || "Failed to stop recording.";
        console.error("[voice-flow] stop error:", err);
        setStatusMsg(msg);
        Alert.alert("Recording Error", msg);
      } finally {
        setIsRecording(false);
        setElapsedSec(0);
        recordingLockRef.current = false;
      }
      return;
    }

    // Optimistic instant UI feedback before awaiting permissions/native recorder
    stopTimer();
    setElapsedSec(0);
    setIsRecording(true);

    if (recordingRef.current) {
      try {
        await recordingRef.current.stopAndUnloadAsync();
      } catch {
        // ignore stale recorder cleanup
      }
      recordingRef.current = null;
    }

    try {
      let perm = await Audio.getPermissionsAsync();
      if (!perm.granted) {
        perm = await Audio.requestPermissionsAsync();
      }
      if (!perm.granted) {
        const msg = "Microphone permission denied. Enable it in Android Settings.";
        setStatusMsg(msg);
        Alert.alert("Permission Required", msg);
        setIsRecording(false);
        return;
      }

      if (!audioModeReadyRef.current) {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });
        audioModeReadyRef.current = true;
      }

      const { recording } = await Audio.Recording.createAsync({
        ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
      });
      recording.setOnRecordingStatusUpdate((st) => {
        if (st.isRecording && typeof st.metering === "number") {
          // Noise floor around -55 dB, non-linear sqrt boost for lively speech bounce
          const raw = Math.max(0, Math.min(1, (st.metering + 55) / 55));
          const curved = raw < 0.08 ? 0 : Math.sqrt(raw);
          if (curved > peakMeterRef.current) peakMeterRef.current = curved;
          meterSamplesRef.current += 1;
          setMeterLevel((prev) => (curved > prev ? prev * 0.35 + curved * 0.65 : prev * 0.72));
        }
      });
      recording.setProgressUpdateInterval(70);
      recordingStartMsRef.current = Date.now();
      peakMeterRef.current = 0;
      meterSamplesRef.current = 0;
      recordingRef.current = recording;
      timerRef.current = setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      const msg = err?.message || "Unable to start microphone.";
      console.error("[voice-flow] start error:", err);
      setStatusMsg(msg);
      Alert.alert("Microphone Error", msg);
      setIsRecording(false);
    } finally {
      recordingLockRef.current = false;
    }
  };

  const handleCopy = async (text: string, id = "hero") => {
    await Clipboard.setStringAsync(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1400);
  };

  const handleShare = async (text: string) => {
    await Share.share({ message: text }).catch((err) =>
      console.warn("[voice-flow] share failed:", err)
    );
  };

  const handleDelete = async (id: string) => {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    await saveHistory(next);
  };

  const keyReady = Boolean((apiKey || keyInput).trim());

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={["top", "bottom"]}>
      <StatusBar style={theme.isDark ? "light" : "dark"} />

      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 12),
            backgroundColor: theme.bg,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <View style={styles.brandRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isTranscribing
                  ? theme.amber
                  : keyReady
                  ? theme.emerald
                  : theme.amber,
              },
            ]}
          />
          <Text style={[styles.brandTitle, { color: theme.text }]} numberOfLines={1}>
            voice flow
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setLangModalOpen(true)}
          style={[
            styles.langPill,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.langPillText, { color: theme.text }]} numberOfLines={1}>
            {activeLangLabel}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {tab === "record" && (
          <ScrollView
            contentContainerStyle={styles.recordStage}
            keyboardShouldPersistTaps="handled"
          >
            {/* Compact Status Strip */}
            <View
              style={[
                styles.statusStrip,
                { backgroundColor: theme.card, borderColor: theme.borderCyan },
              ]}
            >
              <View style={styles.statusStripItem}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: keyReady ? theme.emerald : theme.amber },
                  ]}
                />
                <Text style={[styles.statusStripText, { color: theme.muted }]}>
                  {keyReady ? "Groq Ready" : "Key Missing"}
                </Text>
              </View>
              <Text style={[styles.statusStripText, { color: theme.muted }]}>
                {language === "auto" && detectedLangLabel
                  ? `Auto · ${detectedLangLabel}${latestLatency !== null ? ` · ${latestLatency} ms` : ""}`
                  : latestLatency !== null
                  ? `${latestLatency} ms`
                  : "whisper-v3-turbo"}
              </Text>
            </View>

            {/* Single Unified Pressable wrapping Orb, Timer Pill & Label */}
            <Pressable
              onPress={holdToTalk ? undefined : handleToggleRecord}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              disabled={isTranscribing}
              hitSlop={16}
              android_ripple={{ color: "rgba(120,87,255,0.28)", borderless: true }}
              style={styles.dictatePressable}
            >
              <Animated.View
                pointerEvents="box-only"
                style={[styles.dictateInner, { transform: [{ scale: pressScale }] }]}
              >
                <View style={styles.orbContainer} pointerEvents="none">
                  <Animated.View
                    style={[
                      styles.orbRing,
                      {
                        transform: [{ scale: pulseAnim }],
                        opacity: isRecording
                          ? 0.34
                          : isTranscribing
                          ? 0.25
                          : theme.isDark
                          ? 0.14
                          : 0.10,
                        backgroundColor: isTranscribing
                          ? theme.accentAlt
                          : isRecording
                          ? theme.emerald
                          : theme.accent,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.micButton,
                      {
                        backgroundColor: isRecording ? theme.emerald : theme.card,
                        borderColor: isRecording ? theme.emerald : theme.borderViolet,
                        shadowColor: isRecording ? theme.emerald : theme.accent,
                      },
                    ]}
                  >
                    {isTranscribing ? (
                      <ActivityIndicator color={theme.accentAlt} size="large" />
                    ) : (
                      <View
                        style={
                          isRecording
                            ? [styles.stopSquare, { backgroundColor: "#07080C" }]
                            : [styles.micInnerDot, { backgroundColor: theme.text }]
                        }
                      />
                    )}
                  </View>
                </View>

                <View
                  pointerEvents="none"
                  style={[
                    styles.eqPill,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.eqRow}>
                    {[10, 18, 28, 20, 32, 22, 16, 26, 14].map((h, i) => {
                      const liveH = Math.max(
                        5,
                        Math.round(h * (meterLevel > 0.04 ? 0.35 + meterLevel * 0.9 : 0.7))
                      );
                      return (
                        <Animated.View
                          key={i}
                          style={[
                            styles.eqBar,
                            {
                              height: isRecording ? liveH : Math.max(5, Math.round(h * 0.4)),
                              backgroundColor: isTranscribing
                                ? theme.accentAlt
                                : isRecording
                                ? theme.emerald
                                : theme.muted,
                              transform: [{ scaleY: isRecording ? pulseAnim : 1 }],
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                  <Text style={[styles.eqTimer, { color: theme.muted }]}>
                    {formatClock(elapsedSec)}
                  </Text>
                </View>

                <Text style={[styles.stateTitle, { color: theme.text }]}>
                  {isRecording
                    ? "Listening… Tap to Stop"
                    : isTranscribing
                    ? "Transcribing…"
                    : "Tap to Dictate"}
                </Text>
              </Animated.View>
            </Pressable>

            {statusMsg && (
              <Text style={[styles.errorText, { color: theme.amber }]}>{statusMsg}</Text>
            )}

            {isRecording && (
              <TouchableOpacity
                onPress={handleCancelRecording}
                style={[
                  styles.cancelChip,
                  { backgroundColor: theme.well, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.miniBtnText, { color: theme.text }]}>
                  Cancel / Discard
                </Text>
              </TouchableOpacity>
            )}

            {!isRecording && !isTranscribing && pendingRetryUri && (
              <View style={[styles.btnRow, { marginTop: 14, width: "100%" }]}>
                <TouchableOpacity
                  onPress={() => transcribeUri(pendingRetryUri)}
                  style={[styles.primaryBtn, { backgroundColor: theme.primaryBg }]}
                >
                  <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                    Retry last audio
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setPendingRetryUri(null);
                    setStatusMsg(null);
                  }}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.card, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                    Discard
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {latestText ? (
              <View
                style={[
                  styles.previewCard,
                  { backgroundColor: theme.card, borderColor: theme.borderViolet },
                ]}
              >
                <Text style={[styles.previewText, { color: theme.text }]}>
                  {latestText}
                </Text>
                <View style={styles.previewActions}>
                  <TouchableOpacity
                    onPress={() => handleCopy(latestText, "hero")}
                    style={[styles.actionBtn, { backgroundColor: theme.well }]}
                  >
                    <Text
                      style={[
                        styles.actionBtnText,
                        { color: copiedId === "hero" ? theme.emerald : theme.text },
                      ]}
                    >
                      {copiedId === "hero" ? "Copied ✓" : "Copy"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleShare(latestText)}
                    style={[styles.actionBtn, { backgroundColor: theme.well }]}
                  >
                    <Text style={[styles.actionBtnText, { color: theme.text }]}>
                      Share
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setLatestText("")}
                    style={[styles.actionBtn, { backgroundColor: theme.well }]}
                  >
                    <Text style={[styles.actionBtnText, { color: theme.muted }]}>
                      Clear
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </ScrollView>
        )}

        {tab === "history" && (
          <FlatList
            data={history}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            ListHeaderComponent={
              history.length > 0 ? (
                <View style={[styles.btnRow, { marginBottom: 6 }]}>
                  <TouchableOpacity
                    onPress={() => handleExportHistory("json")}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: theme.card, borderColor: theme.border, paddingVertical: 8 },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: theme.text, fontSize: 12 }]}>
                      Export JSON
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleExportHistory("md")}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: theme.card, borderColor: theme.border, paddingVertical: 8 },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: theme.text, fontSize: 12 }]}>
                      Export Markdown
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <Text style={[styles.emptyText, { color: theme.muted }]}>
                No transcripts yet. Tap the mic to start.
              </Text>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.historyCard,
                  { backgroundColor: theme.card, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.historyText, { color: theme.text }]}>
                  {item.text}
                </Text>
                <View style={styles.historyMetaRow}>
                  <Text style={[styles.historyMeta, { color: theme.muted }]}>
                    {item.language.toUpperCase()} · {item.latencyMs} ms
                  </Text>
                  <View style={styles.historyBtns}>
                    <TouchableOpacity
                      onPress={() => handleCopy(item.text, item.id)}
                      style={[styles.miniBtn, { backgroundColor: theme.well }]}
                    >
                      <Text
                        style={[
                          styles.miniBtnText,
                          { color: copiedId === item.id ? theme.emerald : theme.text },
                        ]}
                      >
                        {copiedId === item.id ? "Copied" : "Copy"}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleShare(item.text)}
                      style={[styles.miniBtn, { backgroundColor: theme.well }]}
                    >
                      <Text style={[styles.miniBtnText, { color: theme.text }]}>
                        Share
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(item.id)}
                      style={[styles.miniBtn, { backgroundColor: theme.well }]}
                    >
                      <Text style={[styles.miniBtnText, { color: theme.muted }]}>
                        Del
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}
          />
        )}

        {tab === "settings" && (
          <ScrollView contentContainerStyle={styles.settingsWrap}>
            {/* Theme Selector */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.panelTitle, { color: theme.text }]}>Appearance</Text>
              <View
                style={[
                  styles.segmentedWrap,
                  { backgroundColor: theme.well, borderColor: theme.border },
                ]}
              >
                {(
                  [
                    { id: "system", label: "Default" },
                    { id: "dark", label: "Dark" },
                    { id: "light", label: "Light" },
                  ] as { id: ThemeMode; label: string }[]
                ).map((opt) => {
                  const active = themeMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => handleThemeChange(opt.id)}
                      style={[
                        styles.segmentedBtn,
                        active && {
                          backgroundColor: theme.card,
                          borderColor: theme.borderViolet,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedText,
                          { color: active ? theme.text : theme.muted },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Groq API Key */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.borderViolet },
              ]}
            >
              <View style={styles.panelHeaderRow}>
                <Text style={[styles.panelTitle, { color: theme.text }]}>
                  Groq API Key (Free BYOK)
                </Text>
                <TouchableOpacity
                  onPress={() => Linking.openURL("https://console.groq.com/keys")}
                >
                  <Text style={[styles.linkText, { color: theme.accentAlt }]}>
                    Get free key →
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.panelDesc, { color: theme.muted }]}>
                Stored securely on device. Audio goes directly to Groq whisper-large-v3-turbo.
              </Text>

              <TextInput
                value={keyInput}
                onChangeText={setKeyInput}
                placeholder="gsk_..."
                placeholderTextColor={theme.muted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.well,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />

              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={handleSaveKey}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.primaryBg, shadowColor: theme.accent },
                  ]}
                >
                  <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                    Save Key
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleTestKey}
                  disabled={testingKey}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                    {testingKey ? "Testing…" : "Test Key"}
                  </Text>
                </TouchableOpacity>
              </View>

              {keyStatus && (
                <Text
                  style={[
                    styles.statusPill,
                    { color: keyStatus.ok ? theme.emerald : theme.amber },
                  ]}
                >
                  {keyStatus.msg}
                </Text>
              )}
            </View>

            {/* Language */}
            <TouchableOpacity
              onPress={() => setLangModalOpen(true)}
              style={[
                styles.settingRow,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View>
                <Text style={[styles.panelTitle, { color: theme.text }]}>Language</Text>
                <Text style={[styles.panelDesc, { color: theme.muted }]}>
                  Preserves Devanagari & native scripts
                </Text>
              </View>
              <Text style={[styles.langPillText, { color: theme.text }]}>
                {activeLangLabel}
              </Text>
            </TouchableOpacity>

            {/* Output Mode */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.panelTitle, { color: theme.text }]}>Output Mode</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={() => handleToggleOutputMode("auto_paste")}
                  style={
                    outputMode === "auto_paste"
                      ? [styles.primaryBtn, { backgroundColor: theme.primaryBg }]
                      : [
                          styles.secondaryBtn,
                          { backgroundColor: theme.well, borderColor: theme.border },
                        ]
                  }
                >
                  <Text
                    style={
                      outputMode === "auto_paste"
                        ? [styles.primaryBtnText, { color: theme.primaryText }]
                        : [styles.secondaryBtnText, { color: theme.text }]
                    }
                  >
                    Auto-paste
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleToggleOutputMode("copy_only")}
                  style={
                    outputMode === "copy_only"
                      ? [styles.primaryBtn, { backgroundColor: theme.primaryBg }]
                      : [
                          styles.secondaryBtn,
                          { backgroundColor: theme.well, borderColor: theme.border },
                        ]
                  }
                >
                  <Text
                    style={
                      outputMode === "copy_only"
                        ? [styles.primaryBtnText, { color: theme.primaryText }]
                        : [styles.secondaryBtnText, { color: theme.text }]
                    }
                  >
                    Copy only
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={handleToggleCleanPunct}
                style={styles.inlineToggleRow}
              >
                <Text style={[styles.panelDesc, { color: theme.muted }]}>
                  Clean punctuation (notes mode)
                </Text>
                <Text
                  style={[
                    styles.miniBadgeText,
                    { color: cleanPunct ? theme.emerald : theme.muted },
                  ]}
                >
                  {cleanPunct ? "ON" : "OFF"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleToggleHoldToTalk}
                style={styles.inlineToggleRow}
              >
                <Text style={[styles.panelDesc, { color: theme.muted }]}>
                  Hold-to-Talk (Push-to-Talk)
                </Text>
                <Text
                  style={[
                    styles.miniBadgeText,
                    { color: holdToTalk ? theme.emerald : theme.muted },
                  ]}
                >
                  {holdToTalk ? "ON" : "OFF"}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Custom Vocabulary / Dictionary */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.panelTitle, { color: theme.text }]}>
                Custom Vocabulary
              </Text>
              <Text style={[styles.panelDesc, { color: theme.muted }]}>
                Comma-separated names & terms hinted for English dictation.
              </Text>
              <TextInput
                value={vocabulary}
                onChangeText={handleSaveVocabulary}
                placeholder={DEFAULT_VOCABULARY}
                placeholderTextColor={theme.muted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.well,
                    borderColor: theme.border,
                    color: theme.text,
                    minHeight: 56,
                  },
                ]}
              />
            </View>

            {/* Floating Bubble */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.borderCyan },
              ]}
            >
              <Text style={[styles.panelTitle, { color: theme.text }]}>
                Floating Mic Bubble (Over Apps)
              </Text>
              <Text style={[styles.panelDesc, { color: theme.muted }]}>
                Stays visible over WhatsApp, Instagram & Notes.
              </Text>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.miniBadge,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: overlayAllowed ? theme.emerald : theme.amber },
                    ]}
                  />
                  <Text style={[styles.miniBadgeText, { color: theme.text }]}>
                    Overlay: {overlayAllowed ? "Allowed" : "Locked"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.miniBadge,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: bubbleActive ? theme.emerald : theme.muted },
                    ]}
                  />
                  <Text style={[styles.miniBadgeText, { color: theme.text }]}>
                    Bubble: {bubbleActive ? "Running" : "Stopped"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.miniBadge,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: accessibilityOn ? theme.emerald : theme.muted },
                    ]}
                  />
                  <Text style={[styles.miniBadgeText, { color: theme.text }]}>
                    Auto-Paste: {accessibilityOn ? "ON" : "OFF"}
                  </Text>
                </View>
              </View>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      const allowed = await canDrawOverlays();
                      setOverlayAllowed(allowed);
                      if (!allowed) {
                        await openOverlaySettings();
                        return;
                      }
                      if (bubbleActive) {
                        await stopBubble();
                        setBubbleActive(false);
                      } else {
                        await startBubble();
                        setBubbleActive(true);
                      }
                    } catch (err: any) {
                      Alert.alert("Floating Bubble", err?.message || "Failed to toggle bubble.");
                    }
                  }}
                  style={[styles.primaryBtn, { backgroundColor: theme.primaryBg }]}
                >
                  <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                    {!overlayAllowed
                      ? "Enable Floating Bubble"
                      : bubbleActive
                      ? "Stop Floating Bubble"
                      : "Start Floating Bubble"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openAccessibilitySettings().catch(() => {})}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.well, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                    Auto-Paste
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Voice Flow Keyboard */}
            <View
              style={[
                styles.panel,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.panelTitle, { color: theme.text }]}>
                Voice Flow Keyboard (IME)
              </Text>
              <Text style={[styles.panelDesc, { color: theme.muted }]}>
                1. Open Android Keyboard settings.{"\n"}
                2. Toggle "voice flow" ON, then switch via the globe icon (🌐).
              </Text>
              <TouchableOpacity
                onPress={openKeyboardSettings}
                style={[styles.primaryBtn, { backgroundColor: theme.primaryBg }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                  Enable Voice Flow Keyboard
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.diagText, { color: theme.muted }]}>
              native: Prefs={getKeyboardDiagnostics().hasModule ? "OK" : "MISSING"} · Bubble=
              {getBubbleDiagnostics().hasModule ? "OK" : "MISSING"}
            </Text>
          </ScrollView>
        )}
      </View>

      {/* Floating Bottom Pill Dock */}
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: theme.dockBg,
            borderColor: theme.borderViolet,
            marginBottom: Math.max(insets.bottom, 8),
          },
        ]}
      >
        {(["record", "history", "settings"] as TabId[]).map((id) => {
          const active = tab === id;
          return (
            <TouchableOpacity
              key={id}
              onPress={() => setTab(id)}
              style={[
                styles.tabItem,
                active && {
                  backgroundColor: theme.dockActive,
                  borderColor: theme.borderCyan,
                  borderWidth: 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.tabLabel,
                  { color: active ? theme.text : theme.muted },
                  active && { fontWeight: "600" },
                ]}
              >
                {id === "record"
                  ? "Record"
                  : id === "history"
                  ? "History"
                  : "Settings"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Language Picker Modal */}
      <Modal
        visible={langModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLangModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setLangModalOpen(false)}
        >
          <Pressable
            style={[
              styles.modalSheet,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
            onPress={() => {}}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Select Language
            </Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {LANGUAGE_OPTIONS.map((opt) => {
                const selected = opt.value === language;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => handleSelectLanguage(opt.value)}
                    style={[
                      styles.modalOption,
                      selected && { backgroundColor: theme.well },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        { color: selected ? theme.text : theme.muted },
                        selected && { fontWeight: "600" },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {selected && (
                      <View
                        style={[styles.statusDot, { backgroundColor: theme.emerald }]}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <VoiceFlowApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    minHeight: 52,
    paddingBottom: 10,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    zIndex: 1,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    overflow: "hidden",
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  langPill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  langPillText: {
    fontSize: 12,
    fontWeight: "500",
  },
  content: {
    flex: 1,
  },
  recordStage: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 20,
  },
  statusStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 24,
  },
  statusStripItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  statusStripText: {
    fontSize: 12,
    fontWeight: "500",
  },
  orbContainer: {
    width: 156,
    height: 156,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  dictatePressable: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 28,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  dictateInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  orbRing: {
    position: "absolute",
    width: 140,
    height: 140,
    borderRadius: 70,
  },
  micButton: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  micInnerDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  stopSquare: {
    width: 22,
    height: 22,
    borderRadius: 5,
  },
  eqPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 8,
    marginBottom: 14,
  },
  eqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 32,
  },
  eqBar: {
    width: 3,
    borderRadius: 2,
  },
  eqTimer: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: "600",
  },
  errorText: {
    fontSize: 12,
    marginTop: 10,
    textAlign: "center",
  },
  cancelChip: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewCard: {
    marginTop: 22,
    width: "100%",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  previewText: {
    fontSize: 15,
    lineHeight: 22,
  },
  previewActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
  },
  actionBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  historyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  historyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  historyMetaRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  historyMeta: {
    fontSize: 11,
  },
  historyBtns: {
    flexDirection: "row",
    gap: 8,
  },
  miniBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  miniBtnText: {
    fontSize: 11,
    fontWeight: "500",
  },
  emptyText: {
    textAlign: "center",
    marginTop: 60,
    fontSize: 13,
  },
  settingsWrap: {
    padding: 16,
    gap: 14,
  },
  panel: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  panelHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  panelTitle: {
    fontSize: 14,
    fontWeight: "600",
  },
  panelDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  linkText: {
    fontSize: 12,
    fontWeight: "500",
  },
  segmentedWrap: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  segmentedBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
  },
  segmentedText: {
    fontSize: 12,
    fontWeight: "600",
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: "center",
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: "500",
  },
  statusPill: {
    fontSize: 12,
    fontWeight: "500",
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  miniBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniBadgeText: {
    fontSize: 11,
    fontWeight: "500",
  },
  diagText: {
    fontSize: 10.5,
    textAlign: "center",
    marginTop: 4,
    marginBottom: 12,
  },
  inlineToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  settingRow: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  tabBar: {
    flexDirection: "row",
    borderWidth: 1,
    marginHorizontal: 14,
    borderRadius: 18,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 6,
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: "500",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    padding: 20,
  },
  modalSheet: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 12,
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  modalOptionText: {
    fontSize: 14,
  },
});
