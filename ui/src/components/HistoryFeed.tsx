import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Search, Trash2 } from "lucide-react";
import type { PolishMode, TranscriptItem } from "../types";

interface HistoryFeedProps {
  items: TranscriptItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onDelete: (id: number) => void;
  onCopy: (text: string, id: number) => void;
  copiedId: number | null;
  showSearch?: boolean;
  emptyText?: string;
}

const MODE_LABEL: Record<PolishMode, string> = {
  casual: "Casual",
  formal: "Work",
  code_prompt: "Code",
};

const FILTER_OPTIONS: { id: "all" | PolishMode; label: string }[] = [
  { id: "all", label: "All" },
  { id: "casual", label: "Casual" },
  { id: "formal", label: "Work" },
  { id: "code_prompt", label: "Code" },
];

function formatTime(iso: string) {
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getDateBucket(iso: string): "Today" | "Yesterday" | "Earlier" {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const ts = d.getTime();
  if (ts >= startToday) return "Today";
  if (ts >= startYesterday) return "Yesterday";
  return "Earlier";
}

export function HistoryFeed({
  items,
  searchQuery,
  onSearchChange,
  onDelete,
  onCopy,
  copiedId,
  showSearch = true,
  emptyText = "No transcripts yet. Press ⌥ Space anywhere to dictate.",
}: HistoryFeedProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [modeFilter, setModeFilter] = useState<"all" | PolishMode>("all");

  const filtered = useMemo(() => {
    if (modeFilter === "all") return items;
    return items.filter((item) => item.mode === modeFilter);
  }, [items, modeFilter]);

  const grouped = useMemo(() => {
    const order: ("Today" | "Yesterday" | "Earlier")[] = ["Today", "Yesterday", "Earlier"];
    const map: Record<string, TranscriptItem[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const item of filtered) {
      map[getDateBucket(item.created_at)].push(item);
    }
    return order.filter((k) => map[k].length > 0).map((label) => ({ label, rows: map[label] }));
  }, [filtered]);

  return (
    <div>
      {showSearch && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A8A91]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter transcripts…"
              className="machined-panel w-full rounded-lg py-1.5 pl-9 pr-3 text-[13px] text-[#F5F5F7] placeholder-[#8A8A91]/70 outline-none transition-colors focus:border-white/20"
            />
          </div>

          <div className="machined-inset inline-flex items-center self-start rounded-lg p-0.5">
            {FILTER_OPTIONS.map((opt) => {
              const active = modeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setModeFilter(opt.id)}
                  className={`relative rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    active ? "text-[#F5F5F7]" : "text-[#8A8A91] hover:text-zinc-200"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="history-mode-filter"
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      className="absolute inset-0 rounded-md border border-white/[0.08] bg-[#1E1E22]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="border-t border-white/[0.06] py-14 text-center text-[13px] text-[#8A8A91]">
          {searchQuery || modeFilter !== "all" ? "No matching transcripts." : emptyText}
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => (
            <div key={group.label}>
              <div className="mb-1 px-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#8A8A91]">
                {group.label}
              </div>
              <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                <AnimatePresence initial={false}>
                  {group.rows.map((item) => {
                    const isExpanded = expandedId === item.id;
                    const isCopied = copiedId === item.id;
                    const hasDiff = item.raw_text.trim() !== item.polished_text.trim();

                    return (
                      <motion.div
                        key={item.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="group cursor-pointer rounded-lg px-2 py-3.5 transition-all hover:bg-white/[0.03]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <p className="whitespace-pre-wrap text-[13.5px] leading-[1.55] text-[#F5F5F7]">
                              {item.polished_text}
                            </p>
                            <div className="mt-1.5 flex items-center gap-2.5 text-[11px] text-[#8A8A91]">
                              <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.04em] text-zinc-300">
                                {MODE_LABEL[item.mode] ?? "Casual"}
                              </span>
                              <span className="font-mono tabular-nums">
                                {item.word_count}w
                              </span>
                              {item.processing_time_ms > 0 && (
                                <>
                                  <span className="text-white/[0.14]">·</span>
                                  <span className="font-mono tabular-nums">
                                    {Math.round(item.processing_time_ms)} ms
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 pt-0.5">
                            <span className="font-mono text-[11px] text-[#8A8A91] tabular-nums transition-opacity group-hover:opacity-0">
                              {formatTime(item.created_at)}
                            </span>

                            <div
                              className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => onCopy(item.polished_text, item.id)}
                                title="Copy"
                                className="flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-[#8A8A91] transition-colors hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                                    <span className="font-mono text-[10px] text-[#22C55E]">
                                      Copied
                                    </span>
                                  </>
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(item.id)}
                                title="Delete"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-[#8A8A91] transition-colors hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {isExpanded && hasDiff && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.16 }}
                              className="overflow-hidden"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="machined-inset mt-3 rounded-lg px-3 py-2.5">
                                <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[#8A8A91]">
                                  Raw capture
                                </div>
                                <p className="text-[12.5px] leading-relaxed text-[#8A8A91]">
                                  {item.raw_text}
                                </p>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
