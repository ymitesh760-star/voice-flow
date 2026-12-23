import { AnimatePresence, motion } from "framer-motion";
import { Check, Square, X } from "lucide-react";
import type { DictationPhase, PolishMode } from "../types";

interface FloatingPillProps {
  phase: DictationPhase;
  mode: PolishMode;
  onModeChange: (mode: PolishMode) => void;
  audioLevels: number[];
  elapsedMs: number;
  lastLatencyMs: number | null;
  liveTranscript?: string;
  onToggleRecord: () => void;
  onCancel?: () => void;
  engineReady?: boolean;
}

const MODE_BADGE: Record<PolishMode, string> = {
  casual: "Casual",
  formal: "Work",
  code_prompt: "Code",
};

function formatClock(ms: number) {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function FloatingPill({
  phase,
  mode,
  audioLevels,
  elapsedMs,
  onToggleRecord,
  onCancel,
  engineReady = true,
}: FloatingPillProps) {
  const isListening = phase === "listening";
  const isPolishing = phase === "polishing";
  const isCopied = phase === "copied";
  const bars = audioLevels.slice(4, 18);

  return (
    <div className="flex justify-center">
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 520, damping: 28, mass: 0.65 }}
        className={`pill-hardware relative flex items-center gap-2.5 overflow-hidden rounded-full ${
          isListening
            ? "h-[42px] px-3"
            : isPolishing
            ? "h-[38px] px-3.5"
            : isCopied
            ? "h-[38px] px-3.5 border-[#22C55E]/40"
            : "h-[32px] px-3"
        }`}
      >
        {isPolishing && (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.14] to-transparent"
            animate={{ x: ["-100%", "100%"] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {phase === "idle" && (
            <motion.button
              key="idle"
              type="button"
              onClick={onToggleRecord}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.14 }}
              className="flex items-center gap-2"
            >
              <motion.span
                className="h-[6px] w-[6px] rounded-full"
                style={{
                  backgroundColor: engineReady ? "#22C55E" : "#F59E0B",
                }}
                animate={{ opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              />
              <span className="h-[2px] w-6 rounded-full bg-white/30" />
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#8A8A91]">
                {MODE_BADGE[mode]}
              </span>
            </motion.button>
          )}

          {isListening && (
            <motion.div
              key="listening"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.12 }}
              className="flex items-center gap-2.5"
            >
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Cancel recording"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-[#8A8A91] transition-colors hover:bg-white/[0.16] hover:text-[#F5F5F7]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}

              <div className="flex h-[20px] items-center gap-[2px]">
                {bars.map((lvl, idx) => (
                  <motion.span
                    key={idx}
                    className="w-[2px] rounded-full bg-[#F5F5F7]"
                    animate={{ height: Math.max(3, Math.round(lvl * 20)) }}
                    transition={{ type: "spring", stiffness: 580, damping: 24, mass: 0.25 }}
                  />
                ))}
              </div>

              <span className="font-mono text-[10.5px] text-[#8A8A91] tabular-nums">
                {formatClock(elapsedMs)}
              </span>

              <span className="hidden rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-300 sm:inline">
                {MODE_BADGE[mode]}
              </span>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onToggleRecord}
                aria-label="Stop recording"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F5F5F7] text-[#0C0C0E]"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
              </motion.button>
            </motion.div>
          )}

          {isPolishing && (
            <motion.div
              key="polishing"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex items-center gap-2"
            >
              <motion.span
                className="h-[6px] w-[6px] rounded-full bg-[#F59E0B]"
                animate={{ scale: [0.85, 1.25, 0.85] }}
                transition={{ duration: 0.8, repeat: Infinity }}
              />
              <span className="font-mono text-[11px] text-[#F5F5F7]">
                Transcribing
              </span>
            </motion.div>
          )}

          {isCopied && (
            <motion.div
              key="copied"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ type: "spring", stiffness: 560, damping: 22 }}
              className="flex items-center gap-1.5 text-[#22C55E]"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.75]" />
              <span className="font-mono text-[11px] text-[#F5F5F7]">Pasted</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
