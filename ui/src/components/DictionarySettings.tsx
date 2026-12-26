import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  LANGUAGE_GROUPS,
  type DictionaryEntry,
  type PolishMode,
  type PolishResult,
  type TranscriptionEngine,
} from "../types";
import { polishTextApi, saveEngineSettings, testGroqKeyApi } from "../lib/api";
import { maskApiKey, setLocalGroqKey } from "../lib/groqDirect";

interface DictionaryViewProps {
  entries: DictionaryEntry[];
  onAdd: (word: string, replacement: string, category: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

const EXAMPLE_CHIPS = [
  { word: "fast api", replacement: "FastAPI" },
  { word: "next js", replacement: "Next.js" },
  { word: "tail wind", replacement: "Tailwind CSS" },
  { word: "mitesh", replacement: "Mitesh Yadav" },
  { word: "hinglish", replacement: "Hinglish" },
];

export function DictionaryView({ entries, onAdd, onDelete }: DictionaryViewProps) {
  const [word, setWord] = useState("");
  const [replacement, setReplacement] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) return;
    setSaving(true);
    try {
      await onAdd(word.trim(), replacement.trim() || word.trim(), "custom");
      setWord("");
      setReplacement("");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdd = async (w: string, r: string) => {
    setSaving(true);
    try {
      await onAdd(w, r, "tech");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <p className="text-[13px] text-[#8A8A91]">
        Names, jargon, and casing fed into Whisper's prompt and applied during local polish.
      </p>

      {/* Quick clickable example chips */}
      <div className="flex flex-wrap items-center gap-2">
        {EXAMPLE_CHIPS.map((chip) => (
          <motion.button
            key={chip.word}
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => handleQuickAdd(chip.word, chip.replacement)}
            disabled={saving}
            className="rounded-full border border-white/[0.08] bg-[#141416] px-3 py-1 font-mono text-[11px] text-[#8A8A91] transition-colors hover:border-white/20 hover:text-[#F5F5F7] disabled:opacity-40"
          >
            + {chip.replacement}
          </motion.button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          placeholder="Spoken phrase (e.g. fast api)"
          className="machined-panel flex-1 rounded-lg px-3 py-2 text-[13px] text-[#F5F5F7] placeholder-[#8A8A91]/70 outline-none focus:border-white/20"
        />
        <input
          type="text"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder="Exact output (e.g. FastAPI)"
          className="machined-panel flex-1 rounded-lg px-3 py-2 text-[13px] text-[#F5F5F7] placeholder-[#8A8A91]/70 outline-none focus:border-white/20"
        />
        <button
          type="submit"
          disabled={saving || !word.trim()}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-[#F5F5F7] px-4 py-2 text-[13px] font-medium text-[#0C0C0E] transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add</span>
        </button>
      </form>

      <div className="machined-panel divide-y divide-white/[0.06] overflow-hidden rounded-xl">
        {entries.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] text-[#8A8A91]">
            No custom words yet.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {entries.map((entry) => (
              <motion.div
                key={entry.id}
                layout
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10, height: 0 }}
                transition={{ duration: 0.16 }}
                className="group flex items-center justify-between px-4 py-2.5 text-[13px]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-[#8A8A91]">{entry.word}</span>
                  <span className="font-mono text-[11px] text-white/25">→</span>
                  <span className="font-mono text-[12.5px] font-medium text-[#F5F5F7]">
                    {entry.replacement}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(entry.id)}
                  aria-label={`Remove ${entry.replacement}`}
                  className="rounded-md p-1 text-[#8A8A91] opacity-0 transition-all hover:bg-white/[0.08] hover:text-[#F5F5F7] group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

interface SettingsViewProps {
  hotkey: string;
  onHotkeyChange: (val: string) => void;
  language: string;
  onLanguageChange: (val: string) => void;
  mode: PolishMode;
  onModeChange: (val: PolishMode) => void;
  autoCopy: boolean;
  onAutoCopyChange: (val: boolean) => void;
  dictionary: DictionaryEntry[];
  engineMode: TranscriptionEngine;
  onEngineModeChange: (val: TranscriptionEngine) => void;
  groqApiKey: string;
  onGroqApiKeyChange: (val: string) => void;
  hasSavedGroqKey: boolean;
  groqKeyMasked: string;
  onGroqSaved: (hasKey: boolean, masked: string) => void;
  userEmail: string | null;
  onSignOut: () => void;
  onOpenAuth: () => void;
}

const SHORTCUT_KEYCAP: Record<string, string> = {
  "Alt+Space": "⌥ Space",
  "CommandOrControl+Shift+Space": "⌘ ⇧ Space",
  "Alt+Shift+D": "⌥ ⇧ D",
};

export function SettingsView({
  hotkey,
  onHotkeyChange,
  language,
  onLanguageChange,
  mode,
  onModeChange,
  autoCopy,
  onAutoCopyChange,
  dictionary,
  engineMode,
  onEngineModeChange,
  groqApiKey,
  onGroqApiKeyChange,
  hasSavedGroqKey,
  groqKeyMasked,
  onGroqSaved,
  userEmail,
  onSignOut,
  onOpenAuth,
}: SettingsViewProps) {
  const [sandboxText, setSandboxText] = useState(
    "Um, hey like we need to ship fast api dot py with type script."
  );
  const [sandboxResult, setSandboxResult] = useState<PolishResult | null>(null);
  const [polishing, setPolishing] = useState(false);

  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [keyValid, setKeyValid] = useState<boolean | null>(null);

  const runPolish = async () => {
    if (!sandboxText.trim()) return;
    setPolishing(true);
    try {
      const res = await polishTextApi(sandboxText, mode, dictionary);
      setSandboxResult(res);
    } finally {
      setPolishing(false);
    }
  };

  const handleSaveKey = async () => {
    setSavingKey(true);
    setKeyStatus(null);
    setKeyValid(null);
    const trimmed = groqApiKey.trim();
    try {
      // Always persist locally in renderer so packaged apps work without :8765
      setLocalGroqKey(trimmed);
      onGroqSaved(Boolean(trimmed), maskApiKey(trimmed));
      if (trimmed) {
        onEngineModeChange("groq");
      }
      // Best-effort sync to local Python engine if running
      saveEngineSettings({
        transcription_engine: trimmed ? "groq" : engineMode,
        groq_api_key: trimmed,
      }).catch(() => {});
      setKeyValid(Boolean(trimmed));
      setKeyStatus(trimmed ? "Saved locally" : "Cleared");
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyStatus(null);
    setKeyValid(null);
    try {
      const res = await testGroqKeyApi(groqApiKey.trim() || undefined);
      setKeyValid(res.valid);
      setKeyStatus(
        res.valid ? `Verified · ${Math.round(res.latency_ms)} ms` : res.message
      );
    } catch {
      setKeyValid(false);
      setKeyStatus("Network error");
    } finally {
      setTestingKey(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      {/* Hardware-style Transcription Engine Selector */}
      <div className="machined-panel overflow-hidden rounded-xl">
        <div className="border-b border-white/[0.06] px-4 py-3">
          <div className="text-[13px] font-medium text-[#F4F4F5]">
            Transcription Engine
          </div>
          <div className="text-[12px] text-[#8A8A91]">
            Offline Apple Silicon or BYOK Groq Whisper
          </div>
        </div>

        <div className="space-y-4 p-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* Local MLX Card */}
            <button
              type="button"
              onClick={() => onEngineModeChange("local")}
              className={`group relative rounded-lg border p-3.5 text-left transition-all ${
                engineMode === "local"
                  ? "border-white/25 bg-[#1C1C1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "border-white/[0.07] bg-[#0D0D0E] hover:border-white/[0.15]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#F4F4F5]">
                  Local · Apple Silicon
                </span>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                    engineMode === "local"
                      ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]"
                      : "border-white/[0.12] text-transparent"
                  }`}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              </div>
              <div className="mt-1 text-[12px] text-[#8A8A91]">
                mlx-whisper · offline · zero key
              </div>
              <div className="mt-2.5 inline-flex items-center rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10.5px] text-[#8A8A91]">
                ~450–600 ms
              </div>
            </button>

            {/* Groq Cloud Card */}
            <button
              type="button"
              onClick={() => onEngineModeChange("groq")}
              className={`group relative rounded-lg border p-3.5 text-left transition-all ${
                engineMode === "groq"
                  ? "border-white/25 bg-[#1C1C1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "border-white/[0.07] bg-[#0D0D0E] hover:border-white/[0.15]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#F4F4F5]">
                  Groq Cloud · BYOK
                </span>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                    engineMode === "groq"
                      ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]"
                      : "border-white/[0.12] text-transparent"
                  }`}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              </div>
              <div className="mt-1 text-[12px] text-[#8A8A91]">
                whisper-large-v3-turbo · free tier
              </div>
              <div className="mt-2.5 inline-flex items-center rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10.5px] text-[#8A8A91]">
                ~250–350 ms
              </div>
            </button>
          </div>

          {/* Groq API Key Input + Crisp Inline Status Pill */}
          <div className="space-y-2.5 border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="text-[12px] font-medium text-[#F4F4F5]">
                  Groq API Key
                </label>
                {keyStatus && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10.5px] tabular-nums ${
                      keyValid
                        ? "border-[#22C55E]/25 bg-[#22C55E]/10 text-[#22C55E]"
                        : "border-[#F59E0B]/25 bg-[#F59E0B]/10 text-[#F59E0B]"
                    }`}
                  >
                    <span
                      className="h-[4px] w-[4px] rounded-full"
                      style={{
                        backgroundColor: keyValid ? "#22C55E" : "#F59E0B",
                      }}
                    />
                    {keyStatus}
                  </span>
                )}
              </div>

              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
                className="text-[11.5px] text-[#8A8A91] transition-colors hover:text-[#F4F4F5]"
              >
                Get free key →
              </a>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <input
                  type={showKey ? "text" : "password"}
                  value={groqApiKey}
                  onChange={(e) => onGroqApiKeyChange(e.target.value)}
                  placeholder={
                    hasSavedGroqKey ? groqKeyMasked || "Saved locally" : "gsk_..."
                  }
                  className="machined-inset w-full rounded-lg py-2 pl-3 pr-9 font-mono text-[12px] text-[#F4F4F5] placeholder-[#8A8A91]/70 outline-none focus:border-white/25"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A8A91] hover:text-[#F4F4F5]"
                >
                  {showKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={handleSaveKey}
                disabled={savingKey}
                className="rounded-lg border border-white/[0.1] bg-[#0D0D0E] px-3.5 py-2 text-[12px] font-medium text-[#F4F4F5] transition-colors hover:bg-white/[0.06] disabled:opacity-40"
              >
                {savingKey ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={handleTestKey}
                disabled={testingKey || (!groqApiKey.trim() && !hasSavedGroqKey)}
                className="rounded-lg bg-[#F4F4F5] px-3.5 py-2 text-[12px] font-medium text-[#0D0D0E] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {testingKey ? "Testing…" : "Test Key"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Account */}
      <div className="machined-panel flex items-center justify-between gap-4 rounded-xl px-4 py-3.5">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[#F4F4F5]">Account</div>
          <div className="truncate text-[12px] text-[#8A8A91]">
            {userEmail
              ? userEmail
              : "Guest (Local) — sign in to sync dictionary & history"}
          </div>
        </div>
        {userEmail ? (
          <button
            type="button"
            onClick={onSignOut}
            className="shrink-0 rounded-lg border border-white/[0.1] bg-[#0D0D0E] px-3.5 py-1.5 text-[12px] font-medium text-[#F4F4F5] transition-colors hover:bg-white/[0.06]"
          >
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="shrink-0 rounded-lg bg-[#F4F4F5] px-3.5 py-1.5 text-[12px] font-medium text-[#0D0D0E] transition-opacity hover:opacity-90"
          >
            Sign In
          </button>
        )}
      </div>

      {/* General Settings with Physical Keycaps */}
      <div className="machined-panel divide-y divide-white/[0.06] overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium text-[#F4F4F5]">Shortcut</div>
            <div className="text-[12px] text-[#8A8A91]">Global toggle in any app</div>
          </div>
          <div className="flex items-center gap-2.5">
            <motion.kbd
              whileTap={{ scale: 0.92, y: 1 }}
              className="keycap hidden cursor-pointer select-none sm:inline-flex"
            >
              {SHORTCUT_KEYCAP[hotkey] || hotkey}
            </motion.kbd>
            <select
              value={hotkey}
              onChange={(e) => onHotkeyChange(e.target.value)}
              className="machined-inset rounded-lg px-2.5 py-1.5 text-[12px] text-[#F4F4F5] outline-none"
            >
              <option value="Alt+Space">Option + Space</option>
              <option value="CommandOrControl+Shift+Space">⌘ + ⇧ + Space</option>
              <option value="Alt+Shift+D">⌥ + ⇧ + D</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium text-[#F4F4F5]">Language</div>
            <div className="text-[12px] text-[#8A8A91]">Hint passed to Whisper</div>
          </div>
          <select
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="machined-inset rounded-lg px-2.5 py-1.5 text-[12px] text-[#F4F4F5] outline-none"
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

        <div className="flex items-center justify-between px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium text-[#F4F4F5]">Default mode</div>
            <div className="text-[12px] text-[#8A8A91]">Formatting after transcription</div>
          </div>
          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value as PolishMode)}
            className="machined-inset rounded-lg px-2.5 py-1.5 text-[12px] text-[#F4F4F5] outline-none"
          >
            <option value="casual">Casual</option>
            <option value="formal">Work</option>
            <option value="code_prompt">Code</option>
          </select>
        </div>

        <div className="flex items-center justify-between px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium text-[#F5F5F7]">Auto-copy transcripts</div>
            <div className="text-[12px] text-[#8A8A91]">Copy cleaned output immediately</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoCopy}
            onClick={() => onAutoCopyChange(!autoCopy)}
            className={`relative h-[22px] w-[38px] rounded-full border transition-colors ${
              autoCopy
                ? "border-[#22C55E]/40 bg-[#22C55E]/25"
                : "border-white/[0.12] bg-[#0C0C0E]"
            }`}
          >
            <motion.span
              layout
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className={`block h-[16px] w-[16px] rounded-full shadow-sm ${
                autoCopy ? "ml-[18px] bg-[#22C55E]" : "ml-[2px] bg-zinc-400"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Polish preview */}
      <div className="machined-panel rounded-xl p-4">
        <div className="mb-2 text-[13px] font-medium text-[#F4F4F5]">Polish preview</div>
        <textarea
          rows={2}
          value={sandboxText}
          onChange={(e) => setSandboxText(e.target.value)}
          className="machined-inset w-full resize-none rounded-lg p-2.5 text-[13px] text-[#F4F4F5] outline-none focus:border-white/25"
        />
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={runPolish}
            disabled={polishing}
            className="rounded-lg bg-[#F4F4F5] px-3.5 py-1.5 text-[12px] font-medium text-[#0D0D0E] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {polishing ? "Polishing…" : "Test polish"}
          </button>
          {sandboxResult && (
            <span className="truncate font-mono text-[11.5px] text-[#8A8A91]">
              {sandboxResult.polished_text}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
