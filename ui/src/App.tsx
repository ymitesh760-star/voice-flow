import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookA,
  Check,
  Clock,
  Copy,
  Home,
  Mic,
  PictureInPicture2,
  Settings,
  Square,
} from "lucide-react";
import {
  LANGUAGE_GROUPS,
  type DictionaryEntry,
  type EngineHealth,
  type PolishMode,
  type StatsSummary,
  type TranscriptItem,
  type TranscriptionEngine,
} from "./types";
import {
  addDictionaryWord,
  deleteDictionaryWord,
  deleteHistoryItem,
  fetchDictionary,
  fetchEngineSettings,
  fetchHealth,
  fetchHistory,
  saveEngineSettings,
  transcribeAudio,
} from "./lib/api";
import { supabase } from "./lib/supabase";
import { getLocalGroqKey, maskApiKey } from "./lib/groqDirect";
import { useVoiceRecorder } from "./hooks/useVoiceRecorder";
import { StatsStrip } from "./components/StatsStrip";
import { HistoryFeed } from "./components/HistoryFeed";
import { DictionaryView, SettingsView } from "./components/DictionarySettings";
import { AuthScreen } from "./components/AuthScreen";

type NavId = "home" | "history" | "dictionary" | "settings";

const EMPTY_STATS: StatsSummary = {
  total_transcripts: 0,
  total_words: 0,
  total_duration_ms: 0,
  time_saved_mins: 0,
  avg_wpm: 0,
  avg_latency_ms: 0,
};

const STORAGE_MODE_KEY = "voice_flow_mode";
const STORAGE_LANG_KEY = "voice_flow_language";
const STORAGE_ENGINE_KEY = "voice_flow_engine_mode";
const STORAGE_HOTKEY_KEY = "voice_flow_hotkey";
const STORAGE_AUTOCOPY_KEY = "voice_flow_autocopy";
const STORAGE_DICT_KEY = "voice_flow_dictionary_cache";
const STORAGE_GUEST_KEY = "voice_flow_guest_dismissed";

const NAV_ITEMS: { id: NavId; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "history", label: "History", icon: Clock },
  { id: "dictionary", label: "Dictionary", icon: BookA },
  { id: "settings", label: "Settings", icon: Settings },
];

const VIEW_TITLES: Record<NavId, string> = {
  home: "Home",
  history: "History",
  dictionary: "Dictionary",
  settings: "Settings",
};

const MODE_OPTIONS: { id: PolishMode; label: string }[] = [
  { id: "casual", label: "Casual" },
  { id: "formal", label: "Work" },
  { id: "code_prompt", label: "Code" },
];

const HERO_HINTS = [
  "Try pressing ⌥ Space in WhatsApp, Slack, or Notes",
  "Speak in Hinglish, Hindi, or English — auto-detected",
  "Switch between Casual, Work, and Code modes",
  "Use Groq Cloud BYOK for ~300 ms cloud speed",
];

function BrandWaveform() {
  return (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" className="text-[#F4F4F5]">
      <line x1="3.5" y1="7" x2="3.5" y2="11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="7.2" y1="4" x2="7.2" y2="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="10.8" y1="6" x2="10.8" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="14.5" y1="7.5" x2="14.5" y2="10.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function formatClock(ms: number) {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function App() {
  const [nav, setNav] = useState<NavId>("home");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [showAuth, setShowAuth] = useState<boolean>(
    () => localStorage.getItem(STORAGE_GUEST_KEY) !== "true"
  );

  const [mode, setMode] = useState<PolishMode>(() => {
    const saved = localStorage.getItem(STORAGE_MODE_KEY);
    return saved === "formal" || saved === "code_prompt" ? saved : "casual";
  });
  const [language, setLanguage] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_LANG_KEY) || "auto";
    if (saved === "hi" || saved === "hindi") {
      localStorage.setItem(STORAGE_LANG_KEY, "hinglish");
      return "hinglish";
    }
    return saved;
  });
  const [engineMode, setEngineMode] = useState<TranscriptionEngine>(() =>
    localStorage.getItem(STORAGE_ENGINE_KEY) === "groq" ? "groq" : "local"
  );
  const [groqApiKey, setGroqApiKey] = useState(() => getLocalGroqKey());
  const [hasSavedGroqKey, setHasSavedGroqKey] = useState(() => Boolean(getLocalGroqKey()));
  const [groqKeyMasked, setGroqKeyMasked] = useState(() => maskApiKey(getLocalGroqKey()));

  const [health, setHealth] = useState<EngineHealth | null>(null);
  const [engineOnline, setEngineOnline] = useState(false);
  const [history, setHistory] = useState<TranscriptItem[]>([]);
  const [stats, setStats] = useState<StatsSummary>(EMPTY_STATS);
  const [searchQuery, setSearchQuery] = useState("");
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>(() => {
    try {
      const cached = localStorage.getItem(STORAGE_DICT_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copiedHero, setCopiedHero] = useState(false);
  const [hintIndex, setHintIndex] = useState(0);
  const [hotkey, setHotkey] = useState(
    () => localStorage.getItem(STORAGE_HOTKEY_KEY) || "Alt+Space"
  );
  const [autoCopy, setAutoCopy] = useState(() => {
    const val = localStorage.getItem(STORAGE_AUTOCOPY_KEY);
    return val === null ? true : val === "true";
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHintIndex((i) => (i + 1) % HERO_HINTS.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, []);

  const recorder = useVoiceRecorder();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const email = data.session?.user?.email ?? null;
      setUserEmail(email);
      if (email) setShowAuth(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const email = session?.user?.email ?? null;
      setUserEmail(email);
      if (email) setShowAuth(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleContinueGuest = () => {
    localStorage.setItem(STORAGE_GUEST_KEY, "true");
    setShowAuth(false);
  };

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setUserEmail(null);
  };

  const handleModeChange = (next: PolishMode) => {
    setMode(next);
    localStorage.setItem(STORAGE_MODE_KEY, next);
  };

  const handleLanguageChange = (next: string) => {
    setLanguage(next);
    localStorage.setItem(STORAGE_LANG_KEY, next);
    saveEngineSettings({ language: next }).catch(() => {});
  };

  const handleEngineModeChange = (next: TranscriptionEngine) => {
    setEngineMode(next);
    localStorage.setItem(STORAGE_ENGINE_KEY, next);
    saveEngineSettings({ transcription_engine: next }).catch(() => {});
  };

  const copyToClipboard = useCallback(async (text: string) => {
    try {
      if (window.voiceFlow?.copyText) {
        await window.voiceFlow.copyText(text);
        return true;
      }
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth(data);
      setEngineOnline(true);
    } catch {
      setEngineOnline(false);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    const localKey = getLocalGroqKey();
    try {
      const s = await fetchEngineSettings();
      const effectiveMode: TranscriptionEngine =
        s.has_groq_key || !localKey ? s.transcription_engine : "groq";
      setEngineMode(effectiveMode);
      localStorage.setItem(STORAGE_ENGINE_KEY, effectiveMode);
      if (s.language) {
        setLanguage(s.language);
        localStorage.setItem(STORAGE_LANG_KEY, s.language);
      }
      // Never wipe a locally saved Groq key when :8765 has an empty DB
      setHasSavedGroqKey(s.has_groq_key || Boolean(localKey));
      setGroqKeyMasked(s.groq_key_masked || maskApiKey(localKey));
    } catch {
      if (localKey) {
        setHasSavedGroqKey(true);
        setGroqKeyMasked(maskApiKey(localKey));
        setEngineMode("groq");
        localStorage.setItem(STORAGE_ENGINE_KEY, "groq");
      }
    }
  }, []);

  const refreshHistory = useCallback(async (q = "") => {
    try {
      const data = await fetchHistory(q);
      setHistory(data.items);
      setStats(data.stats);
    } catch {
      // engine offline
    }
  }, []);

  const refreshDictionary = useCallback(async () => {
    try {
      const items = await fetchDictionary();
      setDictionary(items);
      localStorage.setItem(STORAGE_DICT_KEY, JSON.stringify(items));
    } catch {
      // keep cache
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    refreshSettings();
    refreshHistory("");
    refreshDictionary();
    const interval = window.setInterval(refreshHealth, 8000);
    return () => window.clearInterval(interval);
  }, [refreshHealth, refreshSettings, refreshHistory, refreshDictionary]);

  useEffect(() => {
    if (!window.voiceFlow?.onHistoryUpdated) return;
    return window.voiceFlow.onHistoryUpdated(() => {
      refreshHistory(searchQuery);
      refreshHealth();
    });
  }, [refreshHistory, refreshHealth, searchQuery]);

  useEffect(() => {
    const unsubNav = window.voiceFlow?.onNavigate?.((target) => {
      if (target === "home" || target === "history" || target === "dictionary" || target === "settings") {
        setNav(target);
      }
    });
    const unsubLang = window.voiceFlow?.onSetLanguage?.((lang) => {
      handleLanguageChange(lang);
    });
    return () => {
      unsubNav?.();
      unsubLang?.();
    };
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      refreshHistory(searchQuery);
    }, 150);
    return () => window.clearTimeout(t);
  }, [searchQuery, refreshHistory]);

  const handleToggleRecord = useCallback(async () => {
    setErrorMsg(null);
    if (recorder.isRecording) {
      setIsTranscribing(true);
      const result = await recorder.stopRecording();
      if (!result || result.blob.size === 0) {
        setIsTranscribing(false);
        return;
      }
      try {
        const record = await transcribeAudio({
          blob: result.blob,
          mode,
          language,
          engineMode,
          groqApiKey: groqApiKey.trim() || undefined,
          durationMs: result.durationMs,
          customTerms: dictionary,
          fallbackText: result.liveTranscript,
          autoPaste: false,
        });
        await refreshHistory(searchQuery);
        if (autoCopy && record.polished_text) {
          await copyToClipboard(record.polished_text);
        }
      } catch (err: any) {
        setErrorMsg(
          err?.message || "Add a Groq API key in Settings or start the local engine."
        );
      } finally {
        setIsTranscribing(false);
      }
    } else {
      const started = await recorder.startRecording();
      if (!started) {
        setErrorMsg("Microphone access unavailable.");
      }
    }
  }, [
    recorder,
    mode,
    language,
    engineMode,
    groqApiKey,
    dictionary,
    searchQuery,
    autoCopy,
    copyToClipboard,
    refreshHistory,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === "Space" && !window.voiceFlow?.isElectron) {
        e.preventDefault();
        handleToggleRecord();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleToggleRecord]);

  const handleDeleteHistory = async (id: number) => {
    try {
      const res = await deleteHistoryItem(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
      setStats(res.stats);
    } catch {
      // ignore
    }
  };

  const handleCopyItem = async (text: string, id: number) => {
    await copyToClipboard(text);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1400);
  };

  const handleAddDictionary = async (
    word: string,
    replacement: string,
    category: string
  ) => {
    const entry = await addDictionaryWord({ word, replacement, category });
    setDictionary((prev) => {
      const filtered = prev.filter((d) => d.id !== entry.id && d.word !== entry.word);
      const next = [...filtered, entry].sort((a, b) =>
        a.replacement.localeCompare(b.replacement)
      );
      localStorage.setItem(STORAGE_DICT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteDictionary = async (id: number) => {
    await deleteDictionaryWord(id);
    setDictionary((prev) => {
      const next = prev.filter((d) => d.id !== id);
      localStorage.setItem(STORAGE_DICT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleHotkeyChange = (val: string) => {
    setHotkey(val);
    localStorage.setItem(STORAGE_HOTKEY_KEY, val);
  };

  const handleAutoCopyChange = (val: boolean) => {
    setAutoCopy(val);
    localStorage.setItem(STORAGE_AUTOCOPY_KEY, String(val));
  };

  if (showAuth && !userEmail) {
    return (
      <AuthScreen
        onContinueGuest={handleContinueGuest}
        onAuthenticated={() => {
          localStorage.setItem(STORAGE_GUEST_KEY, "true");
          setShowAuth(false);
        }}
      />
    );
  }

  const modelActive = Boolean(engineOnline && health?.model_loaded);
  const groqReady = Boolean(hasSavedGroqKey || groqApiKey.trim());
  const engineReady = engineMode === "groq" ? groqReady : modelActive || groqReady;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#0D0D0E] text-[#F4F4F5] md:flex-row">
      {/* Desktop Left Sidebar (>= 768px) */}
      <aside className="hidden w-[210px] shrink-0 flex-col border-r border-white/[0.07] bg-[#111113] md:flex">
        <div className="drag-region flex h-12 items-center gap-2 px-4 pt-2 md:pl-[74px]">
          <BrandWaveform />
          <span className="text-[13px] font-semibold tracking-tight text-[#F4F4F5]">
            voice flow
          </span>
        </div>

        <nav className="mt-4 flex-1 space-y-0.5 px-2.5">
          {NAV_ITEMS.map((item) => {
            const active = nav === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setNav(item.id)}
                className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                  active ? "text-[#F4F4F5]" : "text-[#8A8A91] hover:text-zinc-200"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-lg border border-white/[0.07] bg-[#1B1B1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 stroke-[1.8]" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.06] px-4 py-3">
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#8A8A91]">
            <span
              className="h-[6px] w-[6px] shrink-0 rounded-full"
              style={{
                backgroundColor: engineReady
                  ? "#22C55E"
                  : engineOnline
                  ? "#F59E0B"
                  : "#52525B",
              }}
            />
            <span className="truncate">
              {groqReady && !modelActive
                ? "Groq Ready"
                : engineMode === "groq"
                ? groqReady
                  ? "Groq Ready"
                  : "Groq · no key"
                : modelActive
                ? `MLX · ${health?.chip?.replace("Apple ", "") || "M4"}`
                : engineOnline
                ? "Engine online"
                : "Engine offline"}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Top Bar */}
        <header className="drag-region flex h-12 shrink-0 items-center justify-between border-b border-white/[0.07] px-5 md:px-7">
          <div className="flex items-center gap-2.5">
            <span className="flex items-center md:hidden">
              <BrandWaveform />
            </span>
            <h1 className="text-[13px] font-semibold tracking-tight text-[#F4F4F5]">
              {VIEW_TITLES[nav]}
            </h1>
          </div>

          <div className="no-drag flex items-center gap-3">
            {window.voiceFlow?.isElectron && (
              <button
                type="button"
                onClick={() => window.voiceFlow?.togglePill()}
                title="Show / hide floating mic button"
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-[#8A8A91] transition-colors hover:bg-white/[0.06] hover:text-[#F4F4F5]"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mic</span>
              </button>
            )}
            <kbd className="keycap">⌥ Space</kbd>
          </div>
        </header>

        {/* Scrollable View */}
        <main className="flex-1 overflow-y-auto px-5 py-6 pb-20 md:px-8 md:py-7 md:pb-8">
          <div className="mx-auto max-w-3xl">
            {nav === "home" && (
              <div className="space-y-6">
                {/* Interactive Hero Voice Orb Stage */}
                <section className="machined-panel relative overflow-hidden rounded-2xl px-6 py-8">
                  {/* Ultra-soft reactive ambient radial light */}
                  <motion.div
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-8 h-44 w-72 -translate-x-1/2 rounded-full blur-3xl"
                    animate={{
                      opacity: recorder.isRecording ? 0.22 : isTranscribing ? 0.2 : 0.08,
                      scale: recorder.isRecording ? 1.18 : 1,
                      backgroundColor: isTranscribing
                        ? "#F59E0B"
                        : recorder.isRecording
                        ? "#F5F5F7"
                        : "#22C55E",
                    }}
                    transition={{ duration: 0.45 }}
                  />

                  <div className="relative flex flex-col items-center text-center">
                    {/* Breathing Interactive Orb */}
                    <motion.button
                      type="button"
                      onClick={handleToggleRecord}
                      disabled={isTranscribing}
                      aria-label={recorder.isRecording ? "Stop recording" : "Start recording"}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      animate={
                        recorder.isRecording
                          ? {
                              scale: 1 + (recorder.audioLevels[6] || 0.1) * 0.16,
                            }
                          : isTranscribing
                          ? { scale: [1, 1.05, 1] }
                          : { scale: [1, 1.025, 1] }
                      }
                      transition={
                        recorder.isRecording
                          ? { type: "spring", stiffness: 420, damping: 20 }
                          : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
                      }
                      className={`flex h-20 w-20 items-center justify-center rounded-full border transition-colors disabled:opacity-60 ${
                        recorder.isRecording
                          ? "border-white/30 bg-[#F5F5F7] text-[#0C0C0E] shadow-[0_0_40px_rgba(255,255,255,0.2)]"
                          : isTranscribing
                          ? "border-[#F59E0B]/40 bg-[#1B1B1F] text-[#F59E0B]"
                          : "border-white/[0.14] bg-[#18181B] text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:border-white/25"
                      }`}
                    >
                      {recorder.isRecording ? (
                        <Square className="h-5 w-5 fill-current" />
                      ) : isTranscribing ? (
                        <motion.span
                          className="h-3 w-3 rounded-full bg-[#F59E0B]"
                          animate={{ opacity: [0.4, 1, 0.4] }}
                          transition={{ duration: 0.8, repeat: Infinity }}
                        />
                      ) : (
                        <Mic className="h-6 w-6" />
                      )}
                    </motion.button>

                    {/* Live state title */}
                    <div className="mt-4 flex items-center gap-2">
                      <span
                        className="h-[6px] w-[6px] rounded-full"
                        style={{
                          backgroundColor: isTranscribing
                            ? "#F59E0B"
                            : recorder.isRecording
                            ? "#22C55E"
                            : engineReady
                            ? "#22C55E"
                            : "#F59E0B",
                        }}
                      />
                      <span className="text-[14px] font-medium text-[#F5F5F7]">
                        {recorder.isRecording
                          ? `Listening · ${formatClock(recorder.elapsedMs)}`
                          : isTranscribing
                          ? "Transcribing…"
                          : "Tap orb or press ⌥ Space"}
                      </span>
                    </div>

                    {/* Rotating helpful hint */}
                    <div className="mt-1.5 h-5 overflow-hidden">
                      <AnimatePresence mode="wait">
                        <motion.p
                          key={hintIndex}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.25 }}
                          className="text-[12px] text-[#8A8A91]"
                        >
                          {HERO_HINTS[hintIndex]}
                        </motion.p>
                      </AnimatePresence>
                    </div>

                    {/* Live audio-reactive bars */}
                    <div className="mt-4 flex h-6 items-center justify-center gap-[3px]">
                      {recorder.audioLevels.slice(2, 18).map((lvl, idx) => {
                        const idleBar = [4, 6, 9, 5, 11, 8, 13, 10, 12, 7, 10, 6, 9, 5, 6, 4][idx] || 5;
                        return (
                          <motion.span
                            key={idx}
                            className={`w-[2px] rounded-full ${
                              recorder.isRecording
                                ? "bg-[#F5F5F7]"
                                : isTranscribing
                                ? "bg-[#F59E0B]/70"
                                : "bg-white/20"
                            }`}
                            animate={{
                              height: recorder.isRecording
                                ? Math.max(3, Math.round(lvl * 24))
                                : idleBar,
                            }}
                            transition={{
                              type: "spring",
                              stiffness: 520,
                              damping: 26,
                              mass: 0.25,
                            }}
                          />
                        );
                      })}
                    </div>

                    {/* Quick Mode Segmented Control + Language */}
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <div className="machined-inset inline-flex items-center rounded-lg p-0.5">
                        {MODE_OPTIONS.map((opt) => {
                          const active = mode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleModeChange(opt.id)}
                              className={`relative rounded-md px-3 py-1 text-[12px] font-medium transition-colors ${
                                active ? "text-[#F5F5F7]" : "text-[#8A8A91] hover:text-zinc-300"
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="mode-segment-pill"
                                  transition={{ type: "spring", stiffness: 480, damping: 36 }}
                                  className="absolute inset-0 rounded-md border border-white/[0.08] bg-[#1E1E22] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                                />
                              )}
                              <span className="relative z-10">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <select
                        value={language}
                        onChange={(e) => handleLanguageChange(e.target.value)}
                        aria-label="Language"
                        className="machined-inset rounded-lg px-2.5 py-1.5 text-[12px] text-[#F5F5F7] outline-none"
                      >
                        {LANGUAGE_GROUPS.map((g) => (
                          <optgroup key={g.group} label={g.group}>
                            {g.options.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    {/* Live Mini Transcript Preview */}
                    {history[0] && (
                      <div className="machined-inset mt-5 flex w-full max-w-lg items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left">
                        <p className="min-w-0 flex-1 truncate text-[12.5px] text-zinc-200">
                          {history[0].polished_text.split(" ").map((w, i) => (
                            <motion.span
                              key={`${history[0].id}-${i}`}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              transition={{ delay: Math.min(i * 0.025, 0.35) }}
                            >
                              {w}{" "}
                            </motion.span>
                          ))}
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboard(history[0].polished_text);
                            setCopiedHero(true);
                            window.setTimeout(() => setCopiedHero(false), 1400);
                          }}
                          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#8A8A91] transition-colors hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                        >
                          {copiedHero ? (
                            <>
                              <Check className="h-3 w-3 text-[#22C55E]" />
                              <span className="font-mono text-[#22C55E]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {(errorMsg || recorder.micError) && (
                      <div className="mt-3 rounded-lg border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-3 py-1.5 font-mono text-[11px] text-[#F59E0B]">
                        {errorMsg || recorder.micError}
                      </div>
                    )}
                  </div>
                </section>

                {/* Animated Stats & 7-Day Activity Sparkline */}
                <StatsStrip stats={stats} history={history} />

                {/* Recent Transcripts */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#8A8A91]">
                      Recent Transcripts
                    </h2>
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNav("history")}
                        className="text-[11.5px] text-[#8A8A91] transition-colors hover:text-[#F4F4F5]"
                      >
                        View all →
                      </button>
                    )}
                  </div>
                  <HistoryFeed
                    items={history.slice(0, 8)}
                    searchQuery=""
                    onSearchChange={() => {}}
                    onDelete={handleDeleteHistory}
                    onCopy={handleCopyItem}
                    copiedId={copiedId}
                    showSearch={false}
                  />
                </div>
              </div>
            )}

            {nav === "history" && (
              <HistoryFeed
                items={history}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onDelete={handleDeleteHistory}
                onCopy={handleCopyItem}
                copiedId={copiedId}
                showSearch={true}
              />
            )}

            {nav === "dictionary" && (
              <DictionaryView
                entries={dictionary}
                onAdd={handleAddDictionary}
                onDelete={handleDeleteDictionary}
              />
            )}

            {nav === "settings" && (
              <SettingsView
                hotkey={hotkey}
                onHotkeyChange={handleHotkeyChange}
                language={language}
                onLanguageChange={handleLanguageChange}
                mode={mode}
                onModeChange={handleModeChange}
                autoCopy={autoCopy}
                onAutoCopyChange={handleAutoCopyChange}
                dictionary={dictionary}
                engineMode={engineMode}
                onEngineModeChange={handleEngineModeChange}
                groqApiKey={groqApiKey}
                onGroqApiKeyChange={setGroqApiKey}
                hasSavedGroqKey={hasSavedGroqKey}
                groqKeyMasked={groqKeyMasked}
                onGroqSaved={(hasKey, masked) => {
                  setHasSavedGroqKey(hasKey);
                  setGroqKeyMasked(masked);
                }}
                userEmail={userEmail}
                onSignOut={handleSignOut}
                onOpenAuth={() => setShowAuth(true)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Responsive Mobile / Narrow Bottom Tab Bar (< 768px) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/[0.08] bg-[#111113]/95 px-2 py-1.5 backdrop-blur-xl md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = nav === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setNav(item.id)}
              className={`relative flex flex-col items-center gap-1 rounded-lg px-3.5 py-1.5 text-[10.5px] font-medium transition-colors ${
                active ? "text-[#F4F4F5]" : "text-[#8A8A91]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-active-pill"
                  transition={{ type: "spring", stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg border border-white/[0.08] bg-[#1C1C20]"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
