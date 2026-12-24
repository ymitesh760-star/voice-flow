import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Square, X } from "lucide-react";
import type { DictationPhase, PolishMode, TranscriptionEngine } from "../types";
import { fetchDictionary, pasteTextApi, transcribeAudio } from "../lib/api";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";

const STORAGE_MODE_KEY = "voice_flow_mode";
const STORAGE_LANG_KEY = "voice_flow_language";
const STORAGE_ENGINE_KEY = "voice_flow_engine_mode";
const PILL_BARS = 12;

function formatClock(ms: number) {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function WaveformLogo() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="text-[#F4F4F5]"
    >
      <line x1="3.5" y1="7.2" x2="3.5" y2="10.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="7.2" y1="4.0" x2="7.2" y2="14.0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="10.8" y1="5.8" x2="10.8" y2="12.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="14.5" y1="7.6" x2="14.5" y2="10.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function FloatingPillWindow() {
  const [phase, setPhase] = useState<DictationPhase>("idle");
  const [errorLabel, setErrorLabel] = useState("Error");
  const [mode, setMode] = useState<PolishMode>(() => {
    const saved = localStorage.getItem(STORAGE_MODE_KEY);
    return saved === "formal" || saved === "code_prompt" ? saved : "casual";
  });
  const [language, setLanguage] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_LANG_KEY) || "auto";
    return saved === "hi" || saved === "hindi" ? "hinglish" : saved;
  });
  const [engineMode, setEngineMode] = useState<TranscriptionEngine>(() =>
    localStorage.getItem(STORAGE_ENGINE_KEY) === "groq" ? "groq" : "local"
  );

  const recorder = useVoiceRecorder();
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsubLang = window.voiceFlow?.onSetLanguage?.((lang) => {
      setLanguage(lang);
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    });
    return () => {
      unsubLang?.();
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    window.voiceFlow?.setPillBusy(phase !== "idle");
    const resize = window.voiceFlow?.resizePill;
    if (!resize) return;
    if (phase === "listening") {
      resize(248, 52);
    } else if (phase === "polishing") {
      resize(140, 52);
    } else if (phase === "error") {
      resize(132, 52);
    } else if (phase === "copied") {
      resize(72, 52);
    } else {
      resize(56, 52);
    }
  }, [phase]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_MODE_KEY && e.newValue) {
        if (
          e.newValue === "casual" ||
          e.newValue === "formal" ||
          e.newValue === "code_prompt"
        ) {
          setMode(e.newValue);
        }
      }
      if (e.key === STORAGE_LANG_KEY && e.newValue) {
        setLanguage(e.newValue);
      }
      if (e.key === STORAGE_ENGINE_KEY && e.newValue) {
        setEngineMode(e.newValue === "groq" ? "groq" : "local");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const flashError = useCallback((label: string) => {
    setErrorLabel(label);
    setPhase("error");
    window.setTimeout(() => setPhase("idle"), 1500);
  }, []);

  const handleStopAndTranscribe = useCallback(async () => {
    if (!recorder.isRecording) return;
    setPhase("polishing");
    const result = await recorder.stopRecording();
    if (!result || result.blob.size === 0) {
      console.warn("[voice-flow] stop produced empty audio blob");
      flashError("Mic empty");
      return;
    }

    try {
      const dictionary = await fetchDictionary().catch(() => []);
      const record = await transcribeAudio({
        blob: result.blob,
        mode,
        language,
        engineMode,
        durationMs: result.durationMs,
        customTerms: dictionary,
        fallbackText: result.liveTranscript,
        autoPaste: false,
      });

      const cleanText = record.polished_text?.trim();
      if (!cleanText) {
        console.log("[voice-flow] transcription returned empty text");
        flashError("No speech");
        return;
      }

      const pasteRes = await pasteTextApi(cleanText).catch((err) => {
        console.error("[voice-flow] /paste failed:", err);
        return { copied: false, pasted: false, error: "paste failed" };
      });
      console.log("[voice-flow] /paste result:", pasteRes);

      if (!pasteRes.copied && window.voiceFlow?.copyText) {
        await window.voiceFlow.copyText(cleanText);
      }

      window.voiceFlow?.notifyHistoryUpdated();
      setPhase("copied");
      window.setTimeout(() => {
        setPhase((curr) => (curr === "copied" ? "idle" : curr));
      }, 900);
    } catch (err) {
      console.error("[voice-flow] pill transcribe error:", err);
      flashError("Error");
    }
  }, [recorder, mode, language, engineMode, flashError]);

  const handleStart = useCallback(async () => {
    if (phase === "polishing") return;
    console.log("[voice-flow] starting recording...");
    const ok = await recorder.startRecording();
    if (ok) {
      setPhase("listening");
    } else {
      console.error("[voice-flow] mic start failed");
      flashError("Mic error");
    }
  }, [phase, recorder, flashError]);

  const handleIdleTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current <= 260) {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      // Double-tap cleanly cancels any active capture and hides the floating pill
      if (recorder.isRecording) recorder.cancelRecording();
      setPhase("idle");
      window.voiceFlow?.togglePill();
      return;
    }
    lastTapRef.current = now;
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      handleStart();
    }, 260);
  }, [recorder, handleStart]);

  const handleCancel = useCallback(() => {
    recorder.cancelRecording();
    setPhase("idle");
  }, [recorder]);

  const handleToggle = useCallback(() => {
    if (recorder.isRecording) {
      handleStopAndTranscribe();
    } else {
      handleStart();
    }
  }, [recorder.isRecording, handleStopAndTranscribe, handleStart]);

  useEffect(() => {
    if (!window.voiceFlow?.onToggleRecording) return;
    return window.voiceFlow.onToggleRecording(() => {
      handleToggle();
    });
  }, [handleToggle]);

  const pillLevels = recorder.audioLevels.slice(5, 5 + PILL_BARS);

  return (
    <div className="drag-region flex h-screen w-screen items-center justify-center bg-transparent select-none overflow-hidden">
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 460, damping: 34, mass: 0.65 }}
        className={`pill-hardware relative flex items-center justify-center overflow-hidden rounded-full ${
          phase === "idle"
            ? "h-[40px] w-[40px] hover:border-white/[0.22]"
            : phase === "listening"
            ? "h-[40px] px-2.5"
            : phase === "polishing"
            ? "h-[38px] min-w-[104px] px-4"
            : phase === "error"
            ? "h-[36px] px-3"
            : "h-[38px] w-[38px]"
        }`}
      >
        {phase === "polishing" && (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent"
            animate={{ x: ["-100%", "100%"] }}
            transition={{ duration: 0.95, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {phase === "idle" && (
            <motion.button
              key="idle"
              type="button"
              onClick={handleIdleTap}
              title={`Tap to dictate · Double-tap to hide (${engineMode === "groq" ? "Groq Cloud" : "MLX Local"})`}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.12 }}
              className="no-drag relative flex h-[30px] w-[30px] items-center justify-center rounded-full transition-transform active:scale-95"
            >
              <WaveformLogo />
              <span
                className="absolute bottom-[3px] right-[3px] h-[4.5px] w-[4.5px] rounded-full"
                style={{
                  backgroundColor: engineMode === "groq" ? "#22C55E" : "#F4F4F5",
                }}
              />
            </motion.button>
          )}

          {phase === "listening" && (
            <motion.div
              key="listening"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.12 }}
              className="no-drag flex items-center gap-2.5"
            >
              <button
                type="button"
                onClick={handleCancel}
                aria-label="Cancel recording"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-[#8A8A91] transition-colors hover:bg-white/[0.16] hover:text-[#F4F4F5]"
              >
                <X className="h-3 w-3" />
              </button>

              <div className="flex h-[20px] items-center justify-center gap-[2px]">
                {pillLevels.map((lvl, idx) => (
                  <motion.span
                    key={idx}
                    className="w-[1.75px] rounded-full bg-[#F4F4F5]"
                    animate={{
                      height: Math.max(3, Math.round(lvl * 20)),
                    }}
                    transition={{
                      type: "spring",
                      stiffness: 560,
                      damping: 26,
                      mass: 0.25,
                    }}
                  />
                ))}
              </div>

              <span className="font-mono text-[10px] text-[#8A8A91] tabular-nums">
                {formatClock(recorder.elapsedMs)}
              </span>

              <button
                type="button"
                onClick={handleStopAndTranscribe}
                aria-label="Stop and paste"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F4F4F5] text-[#0D0D0E] transition-transform hover:scale-105 active:scale-95"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
              </button>
            </motion.div>
          )}

          {phase === "polishing" && (
            <motion.div
              key="polishing"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.12 }}
              className="relative flex items-center gap-2"
            >
              <span className="h-[5px] w-[5px] rounded-full bg-[#F59E0B]" />
              <span className="font-mono text-[10.5px] text-[#F4F4F5]">
                {engineMode === "groq" ? "Groq…" : "Local…"}
              </span>
            </motion.div>
          )}

          {phase === "copied" && (
            <motion.div
              key="copied"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: "spring", stiffness: 520, damping: 24 }}
              className="flex items-center justify-center text-[#22C55E]"
            >
              <Check className="h-4 w-4 stroke-[2.5]" />
            </motion.div>
          )}

          {phase === "error" && (
            <motion.div
              key="error"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#F59E0B]"
            >
              <X className="h-3 w-3 shrink-0" />
              <span className="whitespace-nowrap">{errorLabel}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
