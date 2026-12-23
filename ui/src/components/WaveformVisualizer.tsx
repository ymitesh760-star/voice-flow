import { motion } from "framer-motion";
import type { DictationPhase } from "../types";

interface WaveformVisualizerProps {
  levels: number[];
  phase: DictationPhase;
  compact?: boolean;
}

export function WaveformVisualizer({
  levels,
  phase,
  compact = false,
}: WaveformVisualizerProps) {
  const heightPx = compact ? 24 : 34;

  return (
    <div
      className="flex items-center justify-center gap-[3px]"
      style={{ height: `${heightPx}px` }}
      aria-label="Live audio waveform"
    >
      {levels.map((level, idx) => {
        const isListening = phase === "listening";
        const isPolishing = phase === "polishing";
        const isCopied = phase === "copied";

        let targetHeight = 4;
        if (isListening) {
          targetHeight = Math.max(4, Math.round(level * heightPx));
        } else if (isPolishing) {
          const wave = Math.sin((idx / levels.length) * Math.PI * 2);
          targetHeight = 8 + Math.round(Math.abs(wave) * (heightPx * 0.45));
        } else if (isCopied) {
          targetHeight = 5;
        } else {
          // Subtle ambient idle breathing shape
          const centerDist = Math.abs(idx - (levels.length - 1) / 2);
          targetHeight = Math.max(4, Math.round(10 - centerDist * 0.55));
        }

        const bgClass = isListening
          ? "bg-gradient-to-t from-[#7857FF] via-[#9A80FF] to-[#63D8FF]"
          : isPolishing
          ? "bg-gradient-to-t from-[#63D8FF] to-[#7857FF]"
          : isCopied
          ? "bg-emerald-400/90"
          : "bg-white/20";

        return (
          <motion.div
            key={idx}
            className={`w-[3px] rounded-full ${bgClass}`}
            animate={{
              height: targetHeight,
              opacity: isListening ? 0.95 : isPolishing ? 0.85 : isCopied ? 0.9 : 0.45,
              scaleY: isPolishing ? [0.65, 1.15, 0.65] : 1,
            }}
            transition={
              isPolishing
                ? {
                    duration: 0.75,
                    repeat: Infinity,
                    delay: idx * 0.03,
                    ease: "easeInOut",
                  }
                : {
                    type: "spring",
                    stiffness: 420,
                    damping: 26,
                    mass: 0.4,
                  }
            }
          />
        );
      })}
    </div>
  );
}
