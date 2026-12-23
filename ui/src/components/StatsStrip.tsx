import { useEffect, useMemo, useRef, useState } from "react";
import { Flame, Gauge, Timer, Type } from "lucide-react";
import type { StatsSummary, TranscriptItem } from "../types";

interface StatsStripProps {
  stats: StatsSummary;
  history: TranscriptItem[];
}

function useAnimatedNumber(target: number, duration = 420) {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.05) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }
    const startTime = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + diff * eased;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return display;
}

function toLocalDayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

export function StatsStrip({ stats, history }: StatsStripProps) {
  const { wordsToday, streakDays, weekBars, maxDayWords } = useMemo(() => {
    const now = new Date();
    const todayKey = toLocalDayKey(now);
    const byDay = new Map<string, number>();

    for (const item of history) {
      const d = new Date(item.created_at);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDayKey(d);
      byDay.set(key, (byDay.get(key) || 0) + (item.word_count || 0));
    }

    const todayWords = byDay.get(todayKey) || 0;

    // Compute consecutive day streak ending today (or yesterday if none today)
    let streak = 0;
    const cursor = new Date(now);
    if (!byDay.has(todayKey)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (byDay.has(toLocalDayKey(cursor)) && (byDay.get(toLocalDayKey(cursor)) || 0) > 0) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    // 7-day activity sparkline
    const bars: { key: string; label: string; words: number }[] = [];
    let maxW = 1;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toLocalDayKey(d);
      const w = byDay.get(key) || 0;
      if (w > maxW) maxW = w;
      bars.push({
        key,
        label: d.toLocaleDateString(undefined, { weekday: "narrow" }),
        words: w,
      });
    }

    return {
      wordsToday: todayWords,
      streakDays: streak,
      weekBars: bars,
      maxDayWords: maxW,
    };
  }, [history]);

  const animWords = useAnimatedNumber(wordsToday);
  const animWpm = useAnimatedNumber(stats.avg_wpm || 0);
  const animSaved = useAnimatedNumber(stats.time_saved_mins || 0);
  const animStreak = useAnimatedNumber(streakDays);

  return (
    <div className="machined-panel overflow-hidden rounded-xl">
      <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.06] sm:grid-cols-4 sm:divide-y-0">
        <div className="px-4 py-3">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8A8A91]">
            <Type className="h-3 w-3 opacity-70" />
            <span>Words Today</span>
          </div>
          <div className="mt-1 font-mono text-[18px] font-medium tracking-tight text-[#F5F5F7] tabular-nums">
            {Math.round(animWords).toLocaleString()}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8A8A91]">
            <Gauge className="h-3 w-3 opacity-70" />
            <span>WPM Speed</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-mono text-[18px] font-medium tracking-tight text-[#F5F5F7] tabular-nums">
            <span>{stats.avg_wpm > 0 ? Math.round(animWpm) : "—"}</span>
            {stats.avg_wpm > 0 && (
              <span className="text-[10.5px] font-normal text-[#8A8A91]">wpm</span>
            )}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8A8A91]">
            <Timer className="h-3 w-3 opacity-70" />
            <span>Minutes Saved</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-mono text-[18px] font-medium tracking-tight text-[#F5F5F7] tabular-nums">
            <span>{animSaved.toFixed(1)}</span>
            <span className="text-[10.5px] font-normal text-[#8A8A91]">min</span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8A8A91]">
            <Flame className="h-3 w-3 opacity-70" />
            <span>Day Streak</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-mono text-[18px] font-medium tracking-tight text-[#F5F5F7] tabular-nums">
            <span>{Math.round(animStreak)}</span>
            <span className="text-[10.5px] font-normal text-[#8A8A91]">d</span>
          </div>
        </div>
      </div>

      {/* Subtle 7-day activity sparkline bar */}
      <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] bg-[#101012]/60 px-4 py-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#8A8A91]">
          7-day rhythm
        </span>
        <div className="flex items-end gap-2">
          {weekBars.map((bar, idx) => {
            const isToday = idx === weekBars.length - 1;
            const pct = bar.words > 0 ? Math.max(22, Math.round((bar.words / maxDayWords) * 100)) : 14;
            return (
              <div key={bar.key} className="flex flex-col items-center gap-1" title={`${bar.words} words`}>
                <div className="flex h-[18px] w-4 items-end justify-center">
                  <div
                    className={`w-[5px] rounded-full transition-all duration-300 ${
                      bar.words > 0
                        ? isToday
                          ? "bg-[#22C55E]"
                          : "bg-white/60"
                        : "bg-white/[0.12]"
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span
                  className={`font-mono text-[9px] ${
                    isToday ? "text-[#F5F5F7]" : "text-[#8A8A91]"
                  }`}
                >
                  {bar.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
