"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "@/lib/api";

const INDIGO = "#6366F1";
const INDIGO_DIM = "rgba(99,102,241,0.15)";
const INDIGO_BORDER = "rgba(99,102,241,0.25)";
const CARD_BG = "rgba(18,21,28,0.85)";

// ── Types ─────────────────────────────────────────────────────────────────

interface MoodData {
  id: string; score: number; label: string; tags: string[]; log_date: string;
}
interface JournalData {
  id: string; entry_date: string; content: string | null;
  prompt_used: string | null; is_llm_enabled: boolean;
}
interface SessionData {
  id: string; session_date: string; session_type: string;
  subtype: string | null; duration_seconds: number;
  feeling_before: number | null; feeling_after: number | null;
  reflection_note: string | null;
}
interface WeekDay {
  date: string; day_label: string;
  mood_score: number | null; mood_label: string | null;
  session_count: number; session_minutes: number;
}
interface TodayData {
  date: string;
  journal: JournalData | null;
  mood: MoodData | null;
  sessions: SessionData[];
  daily_prompt: string;
  affirmation: string | null;
}
interface WeekData {
  days: WeekDay[];
  avg_mood: number | null;
  mood_logged_count: number;
  total_sessions: number;
  total_minutes: number;
  avg_mood_delta: number | null;
  synthesis: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────

const MOOD_OPTIONS = [
  { score: 1, label: "Rough",  color: "#EF4444" },
  { score: 2, label: "Low",    color: "#F97316" },
  { score: 3, label: "Okay",   color: "#EAB308" },
  { score: 4, label: "Good",   color: "#22C55E" },
  { score: 5, label: "Great",  color: "#6366F1" },
];

const MOOD_TAGS = ["work", "relationships", "body", "sleep", "unknown"];

const BREATHING_METHODS = [
  { key: "box",   label: "Box",          pattern: [4, 4, 4, 4],  desc: "4-4-4-4" },
  { key: "478",   label: "4-7-8",        pattern: [4, 7, 8, 0],  desc: "4-7-8" },
  { key: "physio",label: "Physio Sigh",  pattern: [2, 0, 7, 0],  desc: "Double inhale + long exhale" },
];

const MEDITATION_SUBTYPES = [
  "Body Scan", "Focused Attention", "Loving Kindness", "Silent", "Other"
];

const PRESET_DURATIONS = [5, 10, 15, 20, 30];

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Toast ──────────────────────────────────────────────────────────────────

function Toast({ msg, type }: { msg: string; type: "ok" | "err" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg"
      style={{
        background: type === "ok" ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)",
        border: `1px solid ${type === "ok" ? "rgba(34,197,94,0.4)" : "rgba(239,68,68,0.4)"}`,
        color: type === "ok" ? "#22C55E" : "#EF4444",
        backdropFilter: "blur(12px)",
      }}
    >
      {msg}
    </motion.div>
  );
}

// ── Mood Check-in ─────────────────────────────────────────────────────────

function MoodCheckin({
  current, onSave, selectedDate,
}: {
  current: MoodData | null;
  onSave: (mood: MoodData) => void;
  selectedDate: string;
}) {
  const [selected, setSelected] = useState<number | null>(current?.score ?? null);
  const [tags, setTags] = useState<string[]>(current?.tags ?? []);
  const [saving, setSaving] = useState(false);
  const [showTags, setShowTags] = useState(false);

  // Bug fix: reset state when navigating to a different date
  useEffect(() => {
    setSelected(current?.score ?? null);
    setTags(current?.tags ?? []);
    setShowTags(false);
  }, [selectedDate]);

  async function save(score: number) {
    setSelected(score);
    setShowTags(true);
    setSaving(true);
    try {
      const res = await api.logMood(score, tags, selectedDate) as MoodData;
      onSave(res);
    } finally {
      setSaving(false);
    }
  }

  async function saveTag(newTags: string[]) {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await api.logMood(selected, newTags, selectedDate) as MoodData;
      onSave(res);
    } finally {
      setSaving(false);
    }
  }

  function toggleTag(tag: string) {
    const next = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag];
    setTags(next);
    saveTag(next);
  }

  const activeMood = MOOD_OPTIONS.find(m => m.score === selected);

  return (
    <div className="rounded-xl p-4" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
      <div className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: INDIGO }}>
        How are you feeling?
      </div>

      {/* 5-option mood row */}
      <div className="flex justify-between gap-1 mb-3">
        {MOOD_OPTIONS.map((opt) => {
          const isActive = selected === opt.score;
          return (
            <motion.button
              key={opt.score}
              whileTap={{ scale: 0.9 }}
              onClick={() => save(opt.score)}
              disabled={saving}
              className="flex-1 flex flex-col items-center gap-1.5 py-2.5 rounded-xl transition-all"
              style={{
                background: isActive ? `${opt.color}20` : "rgba(255,255,255,0.03)",
                border: `1px solid ${isActive ? opt.color : "rgba(255,255,255,0.06)"}`,
              }}
            >
              <motion.div
                animate={{ scale: isActive ? 1.15 : 1 }}
                transition={{ type: "spring", stiffness: 400, damping: 20 }}
                className="w-5 h-5 rounded-full"
                style={{ background: opt.color, opacity: isActive ? 1 : 0.35 }}
              />
              <span className="text-xs" style={{ color: isActive ? opt.color : "#8A8FA8" }}>
                {opt.label}
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Tags (shown after selection) */}
      <AnimatePresence>
        {showTags && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="text-xs mb-2" style={{ color: "#8A8FA8" }}>
              What's driving it? <span style={{ opacity: 0.5 }}>(optional)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_TAGS.map((tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    className="px-2.5 py-1 rounded-lg text-xs capitalize transition-all"
                    style={{
                      background: active ? INDIGO_DIM : "rgba(255,255,255,0.04)",
                      border: `1px solid ${active ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
                      color: active ? INDIGO : "#8A8FA8",
                    }}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Current mood display when already logged */}
      {current && !showTags && (
        <div className="text-xs mt-1" style={{ color: "#8A8FA860" }}>
          Logged: <span style={{ color: activeMood?.color }}>{current.label}</span>
          {current.tags?.length > 0 && ` · ${current.tags.join(", ")}`}
          {" "}— <button onClick={() => setShowTags(true)} style={{ color: INDIGO }}>change</button>
        </div>
      )}
    </div>
  );
}

// ── Journal ───────────────────────────────────────────────────────────────

function Journal({
  journal, prompt, onSave, selectedDate,
}: {
  journal: JournalData | null;
  prompt: string;
  onSave: (j: JournalData) => void;
  selectedDate: string;
}) {
  const hasContent = !!(journal?.content?.trim());
  const [open, setOpen] = useState(hasContent);
  const [content, setContent] = useState(journal?.content ?? "");
  const [llmEnabled, setLlmEnabled] = useState(journal?.is_llm_enabled ?? false);
  const [saving, setSaving] = useState(false);
  const [reframe, setReframe] = useState<string | null>(null);
  const [reframing, setReframing] = useState(false);
  const [usePrompt, setUsePrompt] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bug fix: reset state when navigating to a different date
  useEffect(() => {
    const newHasContent = !!(journal?.content?.trim());
    setOpen(newHasContent);
    setContent(journal?.content ?? "");
    setLlmEnabled(journal?.is_llm_enabled ?? false);
    setReframe(null);
    setUsePrompt(false);
  }, [selectedDate]);

  // Autosave with 1.5s debounce
  function handleChange(val: string) {
    setContent(val);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persist(val, llmEnabled), 1500);
  }

  async function persist(text: string, llm: boolean) {
    if (!text.trim()) return;
    setSaving(true);
    try {
      const res = await api.upsertJournal({
        entry_date: selectedDate,
        content: text,
        prompt_used: usePrompt ? prompt : undefined,
        is_llm_enabled: llm,
      }) as JournalData;
      onSave(res);
    } finally {
      setSaving(false);
    }
  }

  async function toggleLlm() {
    const next = !llmEnabled;
    setLlmEnabled(next);
    if (content.trim()) await persist(content, next);
  }

  async function handleReframe() {
    if (!content.trim() || reframing) return;
    setReframing(true);
    setReframe(null);
    try {
      const res = await api.reframeEntry(content) as { reframe: string };
      setReframe(res.reframe);
    } finally {
      setReframing(false);
    }
  }

  function applyPrompt() {
    setUsePrompt(true);
    setContent(prev => prev ? prev : "");
  }

  return (
    <div className="rounded-xl p-4 space-y-3" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
      <div className="flex items-center justify-between">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2"
        >
          <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: INDIGO }}>
            Journal
          </div>
          <span style={{ color: "#8A8FA8", fontSize: 10, transform: open ? "rotate(180deg)" : "none", display: "inline-block", transition: "transform 0.2s" }}>▾</span>
        </button>
        <div className="flex items-center gap-2">
          {saving && <span className="text-xs" style={{ color: "#8A8FA8" }}>saving…</span>}
          {/* Privacy toggle — only show when open */}
          {open && <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={toggleLlm}
            title={llmEnabled ? "SAGE can read this entry" : "Entry is private (SAGE cannot read)"}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-all"
            style={{
              background: llmEnabled ? INDIGO_DIM : "rgba(255,255,255,0.04)",
              border: `1px solid ${llmEnabled ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
              color: llmEnabled ? INDIGO : "#8A8FA8",
            }}
          >
            {llmEnabled ? "🔓 SAGE reads" : "🔒 Private"}
          </motion.button>}
        </div>
      </div>

      {/* Collapsed preview */}
      {!open && (
        <button onClick={() => setOpen(true)} className="w-full text-left">
          <div className="text-sm" style={{ color: hasContent ? "#D0D4E0" : "#8A8FA860" }}>
            {hasContent ? content.slice(0, 80) + (content.length > 80 ? "…" : "") : "Tap to write…"}
          </div>
        </button>
      )}

      {/* Expanded body */}
      <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="overflow-hidden space-y-3"
        >

      {/* Prompt of the day banner */}
      <AnimatePresence>
        {usePrompt && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="rounded-lg px-3 py-2 text-xs italic"
            style={{ background: INDIGO_DIM, color: "#A5B4FC", borderLeft: `3px solid ${INDIGO}` }}
          >
            {prompt}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Text area */}
      <textarea
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={usePrompt ? "Write your thoughts here…" : "What's on your mind today?"}
        rows={6}
        className="w-full resize-none rounded-lg px-3 py-2.5 text-sm outline-none transition-all"
        style={{
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.07)",
          color: "#F0F0F0",
          lineHeight: 1.7,
        }}
      />

      {/* Action row */}
      <div className="flex flex-wrap gap-2">
        {!usePrompt && (
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={applyPrompt}
            className="px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: INDIGO }}
          >
            ✨ Use today&apos;s prompt
          </motion.button>
        )}
        {content.trim().length > 5 && (
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={handleReframe}
            disabled={reframing}
            className="px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{
              background: "rgba(168,85,247,0.1)",
              border: "1px solid rgba(168,85,247,0.25)",
              color: "#A855F7",
              opacity: reframing ? 0.5 : 1,
            }}
          >
            {reframing ? "Reframing…" : "🔄 AI reframe"}
          </motion.button>
        )}
      </div>

      {/* Reframe result */}
      <AnimatePresence>
        {reframe && (() => {
          const isCrisis = reframe.includes("741741") || reframe.includes("988");
          if (isCrisis) {
            return (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="rounded-lg px-4 py-4 text-sm space-y-2"
                style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.3)", color: "#FDE68A" }}
              >
                <div className="text-xs font-semibold" style={{ color: "#F59E0B" }}>A note from SAGE</div>
                <div style={{ lineHeight: 1.7 }}>
                  It sounds like you might be carrying something heavy right now. SAGE isn&apos;t the right support for this — please reach out to someone who can actually help.
                </div>
                <div className="space-y-1 pt-1">
                  <a href="sms:741741?body=HOME" className="block text-xs underline" style={{ color: "#FCD34D" }}>
                    Crisis Text Line — text HOME to 741741
                  </a>
                  <a href="tel:988" className="block text-xs underline" style={{ color: "#FCD34D" }}>
                    988 Suicide &amp; Crisis Lifeline — call or text 988
                  </a>
                </div>
              </motion.div>
            );
          }
          return (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="rounded-lg px-3 py-3 text-sm"
              style={{ background: "rgba(168,85,247,0.08)", border: "1px solid rgba(168,85,247,0.2)", color: "#D8B4FE" }}
            >
              <div className="text-xs font-semibold mb-1.5" style={{ color: "#A855F7" }}>SAGE&apos;s reframe</div>
              {reframe}
            </motion.div>
          );
        })()}
      </AnimatePresence>

        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

// ── Breathing Timer ───────────────────────────────────────────────────────

function BreathingTimer({ onComplete }: { onComplete: (seconds: number) => void }) {
  const [method, setMethod] = useState(BREATHING_METHODS[0]);
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState(0); // 0=inhale 1=hold 2=exhale 3=hold
  const [countdown, setCountdown] = useState(0);
  const [cycles, setCycles] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);

  const PHASE_LABELS = ["Inhale", "Hold", "Exhale", "Hold"];

  function start() {
    setActive(true);
    setPhase(0);
    setCountdown(method.pattern[0]);
    setCycles(0);
    elapsedRef.current = 0;
  }

  function stop() {
    setActive(false);
    if (intervalRef.current) clearInterval(intervalRef.current);
    onComplete(elapsedRef.current);
  }

  useEffect(() => {
    if (!active) return;
    intervalRef.current = setInterval(() => {
      elapsedRef.current += 1;
      setElapsed(elapsedRef.current);
      setCountdown((prev) => {
        if (prev <= 1) {
          // Move to next phase
          setPhase((p) => {
            let next = p;
            do {
              next = (next + 1) % 4;
            } while (method.pattern[next] === 0); // skip zero-duration phases
            if (next === 0) setCycles((c) => c + 1);
            setTimeout(() => setCountdown(method.pattern[next]), 0);
            return next;
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [active, method]);

  const progress = countdown / (method.pattern[phase] || 1);
  const circleSize = 140;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="rounded-xl p-4" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
      <div className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: INDIGO }}>
        Breathing
      </div>

      {/* Method selector */}
      {!active && (
        <div className="flex gap-2 mb-4 flex-wrap">
          {BREATHING_METHODS.map((m) => (
            <button
              key={m.key}
              onClick={() => setMethod(m)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
              style={{
                background: method.key === m.key ? INDIGO_DIM : "rgba(255,255,255,0.04)",
                border: `1px solid ${method.key === m.key ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
                color: method.key === m.key ? INDIGO : "#8A8FA8",
              }}
            >
              {m.label}
              <span className="ml-1 opacity-50">({m.desc})</span>
            </button>
          ))}
        </div>
      )}

      {/* Circle animation */}
      <div className="flex flex-col items-center gap-4">
        <div className="relative" style={{ width: circleSize, height: circleSize }}>
          <svg width={circleSize} height={circleSize} className="absolute inset-0 -rotate-90">
            {/* Track */}
            <circle cx={circleSize / 2} cy={circleSize / 2} r={radius}
              fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={6} />
            {/* Progress */}
            {active && (
              <motion.circle
                cx={circleSize / 2} cy={circleSize / 2} r={radius}
                fill="none" stroke={INDIGO} strokeWidth={6}
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
                strokeLinecap="round"
                transition={{ duration: 0.9, ease: "linear" }}
              />
            )}
          </svg>
          {/* Center content */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {active ? (
              <>
                <motion.div
                  key={phase}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-sm font-semibold"
                  style={{ color: INDIGO }}
                >
                  {PHASE_LABELS[phase]}
                </motion.div>
                <div className="text-3xl font-bold tabular-nums" style={{ color: "#F0F0F0" }}>
                  {countdown}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
                  cycle {cycles + 1}
                </div>
              </>
            ) : (
              <div className="text-xs text-center px-3" style={{ color: "#8A8FA8" }}>
                {method.desc}
              </div>
            )}
          </div>
          {/* Expanding ring animation */}
          {active && (
            <motion.div
              className="absolute inset-0 rounded-full border"
              style={{ borderColor: `${INDIGO}30` }}
              animate={{ scale: [1, 1.12, 1] }}
              transition={{ duration: method.pattern[0] || 4, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
        </div>

        <div className="flex gap-3">
          {!active ? (
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={start}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold"
              style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: INDIGO }}
            >
              ▶ Start
            </motion.button>
          ) : (
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={stop}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold"
              style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", color: "#EF4444" }}
            >
              ■ Stop · {formatDuration(elapsed)}
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Meditation Timer ──────────────────────────────────────────────────────

function MeditationTimer({ onComplete }: { onComplete: (session: Partial<SessionData>) => void }) {
  const [mode, setMode] = useState<"preset" | "stopwatch">("preset");
  const [preset, setPreset] = useState(10);
  const [active, setActive] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [subtype, setSubtype] = useState("Silent");
  const [feelingBefore, setFeelingBefore] = useState<number | null>(null);
  const [feelingAfter, setFeelingAfter] = useState<number | null>(null);
  const [reflection, setReflection] = useState("");
  const [phase, setPhase] = useState<"setup" | "running" | "done">("setup");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const totalSeconds = mode === "preset" ? preset * 60 : elapsed;
  const remaining = mode === "preset" ? Math.max(0, preset * 60 - elapsed) : elapsed;
  const progress = mode === "preset" ? elapsed / (preset * 60) : 0;

  function start() {
    if (!feelingBefore) return;
    setPhase("running");
    setActive(true);
    setElapsed(0);
    intervalRef.current = setInterval(() => {
      setElapsed((e) => {
        const next = e + 1;
        if (mode === "preset" && next >= preset * 60) {
          setActive(false);
          setPhase("done");
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
        return next;
      });
    }, 1000);
  }

  function stop() {
    setActive(false);
    setPhase("done");
    if (intervalRef.current) clearInterval(intervalRef.current);
  }

  function finish() {
    onComplete({
      session_type: "meditation",
      subtype: subtype.toLowerCase().replace(/ /g, "_"),
      duration_seconds: elapsed,
      feeling_before: feelingBefore ?? undefined,
      feeling_after: feelingAfter ?? undefined,
      reflection_note: reflection.trim() || undefined,
    });
    // Reset
    setPhase("setup");
    setElapsed(0);
    setFeelingBefore(null);
    setFeelingAfter(null);
    setReflection("");
  }

  const circleSize = 160;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="rounded-xl p-4 space-y-4" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
      <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: INDIGO }}>
        Meditation
      </div>

      {phase === "setup" && (
        <div className="space-y-3">
          {/* Mode toggle */}
          <div className="flex gap-2">
            {(["preset", "stopwatch"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all"
                style={{
                  background: mode === m ? INDIGO_DIM : "rgba(255,255,255,0.04)",
                  border: `1px solid ${mode === m ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
                  color: mode === m ? INDIGO : "#8A8FA8",
                }}
              >
                {m === "preset" ? "Set duration" : "Stopwatch"}
              </button>
            ))}
          </div>

          {/* Preset duration */}
          {mode === "preset" && (
            <div className="flex gap-2 flex-wrap">
              {PRESET_DURATIONS.map((d) => (
                <button key={d} onClick={() => setPreset(d)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
                  style={{
                    background: preset === d ? INDIGO_DIM : "rgba(255,255,255,0.04)",
                    border: `1px solid ${preset === d ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
                    color: preset === d ? INDIGO : "#8A8FA8",
                  }}
                >
                  {d} min
                </button>
              ))}
            </div>
          )}

          {/* Subtype */}
          <div>
            <div className="text-xs mb-1.5" style={{ color: "#8A8FA8" }}>Type</div>
            <div className="flex gap-2 flex-wrap">
              {MEDITATION_SUBTYPES.map((s) => (
                <button key={s} onClick={() => setSubtype(s)}
                  className="px-2.5 py-1 rounded-lg text-xs transition-all capitalize"
                  style={{
                    background: subtype === s ? INDIGO_DIM : "rgba(255,255,255,0.04)",
                    border: `1px solid ${subtype === s ? INDIGO_BORDER : "rgba(255,255,255,0.08)"}`,
                    color: subtype === s ? INDIGO : "#8A8FA8",
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Feeling before */}
          <div>
            <div className="text-xs mb-1.5" style={{ color: "#8A8FA8" }}>
              How do you feel right now? <span style={{ color: "#EF4444" }}>*</span>
            </div>
            <div className="flex gap-1.5">
              {MOOD_OPTIONS.map((o) => (
                <button key={o.score} onClick={() => setFeelingBefore(o.score)}
                  className="flex-1 py-1.5 rounded-lg text-xs transition-all"
                  style={{
                    background: feelingBefore === o.score ? `${o.color}20` : "rgba(255,255,255,0.03)",
                    border: `1px solid ${feelingBefore === o.score ? o.color : "rgba(255,255,255,0.06)"}`,
                    color: feelingBefore === o.score ? o.color : "#8A8FA8",
                  }}
                >
                  {o.score}
                </button>
              ))}
            </div>
          </div>

          <motion.button
            whileTap={{ scale: feelingBefore ? 0.95 : 1 }}
            onClick={() => {
              if (!feelingBefore) {
                const el = document.getElementById("meditation-feeling-hint");
                if (el) { el.style.opacity = "1"; setTimeout(() => { el.style.opacity = "0"; }, 2000); }
                return;
              }
              start();
            }}
            className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all"
            style={{
              background: feelingBefore ? INDIGO_DIM : "rgba(255,255,255,0.04)",
              border: `1px solid ${feelingBefore ? INDIGO_BORDER : "rgba(255,255,255,0.06)"}`,
              color: feelingBefore ? INDIGO : "#8A8FA8",
            }}
          >
            ▶ Begin
          </motion.button>
          <div
            id="meditation-feeling-hint"
            className="text-xs text-center transition-opacity duration-500"
            style={{ color: "#EF4444", opacity: 0 }}
          >
            Rate how you feel first — it takes 1 second and makes the data useful.
          </div>
        </div>
      )}

      {phase === "running" && (
        <div className="flex flex-col items-center gap-4">
          {/* Circle timer */}
          <div className="relative" style={{ width: circleSize, height: circleSize }}>
            <svg width={circleSize} height={circleSize} className="absolute inset-0 -rotate-90">
              <circle cx={circleSize / 2} cy={circleSize / 2} r={radius}
                fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={5} />
              {mode === "preset" && (
                <motion.circle
                  cx={circleSize / 2} cy={circleSize / 2} r={radius}
                  fill="none" stroke={INDIGO} strokeWidth={5}
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress)}
                  strokeLinecap="round"
                  transition={{ duration: 1, ease: "linear" }}
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-3xl font-bold tabular-nums" style={{ color: "#F0F0F0" }}>
                {formatDuration(mode === "preset" ? remaining : elapsed)}
              </div>
              <div className="text-xs mt-1" style={{ color: "#8A8FA8" }}>
                {mode === "preset" ? "remaining" : "elapsed"}
              </div>
            </div>
            {/* Gentle pulse */}
            <motion.div
              className="absolute inset-0 rounded-full border"
              style={{ borderColor: `${INDIGO}20` }}
              animate={{ scale: [1, 1.06, 1] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={stop}
            className="px-6 py-2.5 rounded-xl text-sm font-semibold"
            style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", color: "#EF4444" }}
          >
            ■ End session
          </motion.button>
        </div>
      )}

      {phase === "done" && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
          <div className="text-center">
            <div className="text-2xl font-bold" style={{ color: INDIGO }}>{formatDuration(elapsed)}</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>session complete</div>
          </div>
          {/* Feeling after */}
          <div>
            <div className="text-xs mb-1.5" style={{ color: "#8A8FA8" }}>How do you feel now?</div>
            <div className="flex gap-1.5">
              {MOOD_OPTIONS.map((o) => (
                <button key={o.score} onClick={() => setFeelingAfter(o.score)}
                  className="flex-1 py-1.5 rounded-lg text-xs transition-all"
                  style={{
                    background: feelingAfter === o.score ? `${o.color}20` : "rgba(255,255,255,0.03)",
                    border: `1px solid ${feelingAfter === o.score ? o.color : "rgba(255,255,255,0.06)"}`,
                    color: feelingAfter === o.score ? o.color : "#8A8FA8",
                  }}
                >
                  {o.score}
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder="Any thoughts from the session? (optional)"
            rows={3}
            className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none"
            style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.07)",
              color: "#F0F0F0",
            }}
          />
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={finish}
            className="w-full py-2.5 rounded-xl text-sm font-semibold"
            style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: INDIGO }}
          >
            Save session
          </motion.button>
        </motion.div>
      )}
    </div>
  );
}

// ── Week View ─────────────────────────────────────────────────────────────

function WeekView({ week, onNavigate }: { week: WeekData; onNavigate: (date: string) => void }) {
  const [synthesis, setSynthesis] = useState<string | null>(week.synthesis ?? null);
  const [synthesizing, setSynthesizing] = useState(false);

  // Sync cached synthesis when week prop changes (e.g. date navigation)
  useEffect(() => {
    setSynthesis(week.synthesis ?? null);
  }, [week.synthesis]);

  async function handleSynthesize() {
    setSynthesizing(true);
    try {
      const res = await api.synthesizeWeek() as { synthesis: string };
      setSynthesis(res.synthesis);
    } finally {
      setSynthesizing(false);
    }
  }

  const moodColors: Record<number, string> = {
    1: "#EF4444", 2: "#F97316", 3: "#EAB308", 4: "#22C55E", 5: "#6366F1",
  };

  return (
    <div className="rounded-xl p-4 space-y-4" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
      <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: INDIGO }}>
        This Week
      </div>

      {/* Day pills */}
      <div className="grid grid-cols-7 gap-1">
        {week.days.map((d) => {
          const color = d.mood_score ? moodColors[d.mood_score] : "rgba(255,255,255,0.06)";
          return (
            <motion.button
              key={d.date}
              whileTap={{ scale: 0.9 }}
              onClick={() => onNavigate(d.date)}
              className="flex flex-col items-center gap-1 py-1.5 rounded-lg"
              style={{ background: "rgba(255,255,255,0.02)" }}
              title={d.mood_label ?? "No mood logged"}
            >
              <span className="text-xs" style={{ color: "#8A8FA8" }}>{d.day_label}</span>
              <motion.div
                className="w-4 h-4 rounded-full"
                style={{ background: color }}
                animate={{ scale: d.mood_score ? 1 : 0.6, opacity: d.mood_score ? 1 : 0.3 }}
              />
              {d.session_count > 0 && (
                <div className="w-1 h-1 rounded-full" style={{ background: INDIGO }} />
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: "Avg Mood", value: week.avg_mood ? MOOD_OPTIONS[Math.round(week.avg_mood) - 1]?.label : "—" },
          { label: "Sessions", value: week.total_sessions },
          { label: "Minutes", value: week.total_minutes },
          {
            label: "Feeling Shift",
            value: week.avg_mood_delta != null
              ? (week.avg_mood_delta > 0 ? `+${week.avg_mood_delta}` : String(week.avg_mood_delta))
              : "—",
          },
        ].map(({ label, value }) => (
          <div key={label} className="rounded-lg p-2 text-center"
            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="text-sm font-bold" style={{ color: "#F0F0F0" }}>{value}</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>{label}</div>
          </div>
        ))}
      </div>

      {/* AI synthesis */}
      {!synthesis ? (
        <motion.button
          whileTap={{ scale: 0.95 }}
          onClick={handleSynthesize}
          disabled={synthesizing}
          className="w-full py-2 rounded-lg text-xs font-medium"
          style={{
            background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`,
            color: INDIGO, opacity: synthesizing ? 0.6 : 1,
          }}
        >
          {synthesizing ? "SAGE is reading your week…" : "✨ Generate weekly insight"}
        </motion.button>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-lg p-3 text-sm"
          style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: "#A5B4FC", lineHeight: 1.7 }}
        >
          <div className="text-xs font-semibold mb-1.5" style={{ color: INDIGO }}>Weekly insight</div>
          {synthesis}
        </motion.div>
      )}
    </div>
  );
}

// ── Affirmations Panel ────────────────────────────────────────────────────

function AffirmationsPanel({
  affirmation, onUpdate,
}: {
  affirmation: string | null;
  onUpdate: (text: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [affirmations, setAffirmations] = useState<{ id: string; text: string }[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [newText, setNewText] = useState("");
  const [loaded, setLoaded] = useState(false);

  async function load() {
    if (loaded) return;
    const res = await api.getAffirmations() as { id: string; text: string }[];
    setAffirmations(res);
    setLoaded(true);
  }

  async function handleOpen() {
    setOpen(true);
    load();
  }

  async function generate() {
    setGenerating(true);
    try {
      const res = await api.generateAffirmations() as { suggestions: string[] };
      setSuggestions(res.suggestions);
    } finally {
      setGenerating(false);
    }
  }

  async function save(text: string) {
    const res = await api.createAffirmation(text) as { id: string; text: string };
    setAffirmations((prev) => [res, ...prev]);
    setSuggestions((prev) => prev.filter((s) => s !== text));
    setNewText("");
    onUpdate(text);
  }

  async function remove(id: string) {
    await api.deleteAffirmation(id);
    setAffirmations((prev) => prev.filter((a) => a.id !== id));
    if (affirmations.length === 1) onUpdate(null);
  }

  return (
    <>
      {affirmation ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="rounded-xl px-4 py-3 text-center relative"
          style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}` }}
        >
          <div className="text-sm italic" style={{ color: "#A5B4FC" }}>&ldquo;{affirmation}&rdquo;</div>
          <button onClick={handleOpen}
            className="absolute top-2 right-2 text-xs opacity-40 hover:opacity-70"
            style={{ color: INDIGO }}
          >
            ⚙
          </button>
        </motion.div>
      ) : (
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleOpen}
          className="w-full rounded-xl py-2.5 text-xs font-medium"
          style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: INDIGO }}
        >
          ✦ Add daily affirmation
        </motion.button>
      )}

      {/* Modal */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(6px)" }}
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl p-5 space-y-4"
              style={{ background: "#12151C", border: "1px solid rgba(99,102,241,0.2)" }}
            >
              <div className="font-semibold" style={{ color: "#F0F0F0" }}>Affirmations</div>

              {/* Existing */}
              {affirmations.length > 0 && (
                <div className="space-y-2">
                  {affirmations.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
                      style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}` }}>
                      <span className="text-sm italic flex-1" style={{ color: "#A5B4FC" }}>{a.text}</span>
                      <button onClick={() => remove(a.id)} className="text-xs opacity-40 hover:opacity-70"
                        style={{ color: "#EF4444" }}>✕</button>
                    </div>
                  ))}
                </div>
              )}

              {/* Add custom */}
              <div className="flex gap-2">
                <input
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Write your own…"
                  className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#F0F0F0" }}
                  onKeyDown={(e) => { if (e.key === "Enter" && newText.trim()) save(newText.trim()); }}
                />
                <button
                  onClick={() => newText.trim() && save(newText.trim())}
                  className="px-3 py-2 rounded-lg text-sm font-semibold"
                  style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}`, color: INDIGO }}
                >
                  Add
                </button>
              </div>

              {/* AI suggestions */}
              {suggestions.length === 0 ? (
                <button onClick={generate} disabled={generating}
                  className="w-full py-2 rounded-lg text-xs font-medium"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#8A8FA8" }}
                >
                  {generating ? "Generating…" : "✨ Suggest affirmations with AI"}
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="text-xs" style={{ color: "#8A8FA8" }}>Tap to save one:</div>
                  {suggestions.map((s) => (
                    <motion.button key={s} whileTap={{ scale: 0.97 }}
                      onClick={() => save(s)}
                      className="w-full text-left rounded-lg px-3 py-2 text-sm italic"
                      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#D0D4E0" }}
                    >
                      &ldquo;{s}&rdquo;
                    </motion.button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ── History View ──────────────────────────────────────────────────────────

function HistoryView({ onClose, onSelectDate }: { onClose: () => void; onSelectDate: (d: string) => void }) {
  const [data, setData] = useState<{ journals: JournalData[]; moods: { log_date: string; score: number; label: string }[] } | null>(null);

  useEffect(() => {
    api.getMindfulnessHistory().then((res) => setData(res as any));
  }, []);

  const moodColors: Record<number, string> = {
    1: "#EF4444", 2: "#F97316", 3: "#EAB308", 4: "#22C55E", 5: "#6366F1",
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="space-y-4"
    >
      <div className="flex items-center gap-3">
        <button onClick={onClose} className="text-sm" style={{ color: "#8A8FA8" }}>← Back</button>
        <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>Last 30 Days</div>
      </div>

      {!data ? (
        <div className="text-center py-8 text-sm" style={{ color: "#8A8FA8" }}>Loading…</div>
      ) : (
        <div className="space-y-2">
          {data.moods.map((m) => {
            const journal = data.journals.find((j) => j.entry_date === m.log_date);
            return (
              <motion.button
                key={m.log_date}
                whileTap={{ scale: 0.98 }}
                onClick={() => { onSelectDate(m.log_date); onClose(); }}
                className="w-full rounded-xl px-4 py-3 text-left flex items-center gap-3"
                style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}
              >
                <div className="w-3 h-3 rounded-full shrink-0" style={{ background: moodColors[m.score] }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium" style={{ color: "#F0F0F0" }}>
                    {new Date(m.log_date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                  </div>
                  {journal?.content && (
                    <div className="text-xs truncate mt-0.5" style={{ color: "#8A8FA8" }}>
                      {journal.content.slice(0, 80)}…
                    </div>
                  )}
                </div>
                <div className="text-xs shrink-0" style={{ color: moodColors[m.score] }}>{m.label}</div>
              </motion.button>
            );
          })}
          {data.moods.length === 0 && (
            <div className="text-center py-8 text-sm" style={{ color: "#8A8FA8" }}>No entries yet.</div>
          )}
        </div>
      )}
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────

export default function MindfulnessPage() {
  const [today, setToday] = useState<TodayData | null>(null);
  const [week, setWeek] = useState<WeekData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [showHistory, setShowHistory] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const isToday = selectedDate === todayStr();

  function showToast(msg: string, type: "ok" | "err" = "ok") {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  }

  const loadData = useCallback(async (date: string) => {
    setLoading(true);
    try {
      const [todayRes, weekRes] = await Promise.all([
        api.getMindfulnessToday(date),
        api.getMindfulnessWeek(date),
      ]);
      setToday(todayRes as TodayData);
      setWeek(weekRes as WeekData);
    } catch {
      showToast("Couldn't load mindfulness data.", "err");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(selectedDate);
  }, [selectedDate, loadData]);

  function navigate(dir: -1 | 1) {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() + dir);
    const next = d.toISOString().slice(0, 10);
    if (next > todayStr()) return;
    setSelectedDate(next);
  }

  async function handleSessionComplete(partial: Partial<SessionData>) {
    try {
      await api.logMindfulnessSession({
        session_type: partial.session_type!,
        subtype: partial.subtype != null ? partial.subtype : undefined,
        duration_seconds: partial.duration_seconds!,
        feeling_before: partial.feeling_before != null ? partial.feeling_before : undefined,
        feeling_after: partial.feeling_after != null ? partial.feeling_after : undefined,
        reflection_note: partial.reflection_note != null ? partial.reflection_note : undefined,
        session_date: selectedDate,
      });
      showToast(`${Math.floor((partial.duration_seconds ?? 0) / 60)} min session saved.`);
      // Refresh sessions
      const res = await api.getMindfulnessToday(selectedDate) as TodayData;
      setToday(res);
    } catch {
      showToast("Couldn't save session.", "err");
    }
  }

  async function handleBreathingComplete(seconds: number) {
    if (seconds < 10) return;
    try {
      await api.logMindfulnessSession({
        session_type: "breathing",
        duration_seconds: seconds,
        session_date: selectedDate,
      });
      showToast(`${Math.floor(seconds / 60)}m ${seconds % 60}s breathing session saved.`);
      const res = await api.getMindfulnessToday(selectedDate) as TodayData;
      setToday(res);
    } catch {
      showToast("Couldn't save session.", "err");
    }
  }

  if (showHistory) {
    return (
      <div className="space-y-5">
        <HistoryView
          onClose={() => setShowHistory(false)}
          onSelectDate={(d) => { setSelectedDate(d); setShowHistory(false); }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 flex items-center justify-center rounded-xl text-xl"
            style={{ background: INDIGO_DIM, border: `1px solid ${INDIGO_BORDER}` }}>
            🧘
          </div>
          <div>
            <div className="font-bold" style={{ color: INDIGO }}>Mindfulness</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {isToday ? "Today" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            </div>
          </div>
        </div>
        <button onClick={() => setShowHistory(true)} className="text-xs" style={{ color: INDIGO }}>
          History →
        </button>
      </div>

      {/* Date navigation with calendar picker */}
      <div className="flex items-center justify-center gap-4">
        <button onClick={() => navigate(-1)} className="w-8 h-8 flex items-center justify-center rounded-lg text-sm"
          style={{ background: "rgba(255,255,255,0.04)", color: "#8A8FA8" }}>
          ←
        </button>
        <div className="relative">
          <button
            onClick={() => { try { dateRef.current?.showPicker(); } catch { dateRef.current?.click(); } }}
            className="text-sm font-medium px-3 py-1 rounded-lg"
            style={{ color: "#F0F0F0", background: "rgba(255,255,255,0.04)" }}
          >
            {isToday ? "Today" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
          </button>
          <input
            ref={dateRef}
            type="date"
            value={selectedDate}
            max={todayStr()}
            onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }}
            className="absolute opacity-0 pointer-events-none w-0 h-0"
            style={{ top: 0, left: 0 }}
          />
        </div>
        <button onClick={() => navigate(1)} disabled={isToday}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-sm"
          style={{ background: "rgba(255,255,255,0.04)", color: isToday ? "#8A8FA830" : "#8A8FA8" }}>
          →
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="text-sm" style={{ color: "#8A8FA8" }}>Loading…</div>
        </div>
      ) : today ? (
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedDate}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* Affirmation */}
            <AffirmationsPanel
              affirmation={today.affirmation}
              onUpdate={(text) => setToday((prev) => prev ? { ...prev, affirmation: text } : prev)}
            />

            {/* Daily prompt */}
            {today.daily_prompt && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="rounded-xl px-4 py-3"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
              >
                <div className="text-xs mb-1" style={{ color: "#8A8FA8" }}>Today&apos;s question</div>
                <div className="text-sm" style={{ color: "#D0D4E0", lineHeight: 1.6 }}>
                  {today.daily_prompt}
                </div>
              </motion.div>
            )}

            {/* Mood */}
            <MoodCheckin
              current={today.mood}
              onSave={(m) => setToday((prev) => prev ? { ...prev, mood: m } : prev)}
              selectedDate={selectedDate}
            />

            {/* Journal */}
            <Journal
              journal={today.journal}
              prompt={today.daily_prompt}
              onSave={(j) => setToday((prev) => prev ? { ...prev, journal: j } : prev)}
              selectedDate={selectedDate}
            />

            {/* Meditation */}
            <MeditationTimer onComplete={handleSessionComplete} />

            {/* Breathing */}
            <BreathingTimer onComplete={handleBreathingComplete} />

            {/* Sessions logged today */}
            {today.sessions.length > 0 && (
              <div className="rounded-xl p-4" style={{ background: CARD_BG, border: `1px solid ${INDIGO_BORDER}` }}>
                <div className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: INDIGO }}>
                  Today&apos;s Sessions
                </div>
                <div className="space-y-2">
                  {today.sessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg px-3 py-2"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                      <div>
                        <span className="text-xs font-semibold capitalize" style={{ color: "#F0F0F0" }}>
                          {s.session_type}
                        </span>
                        {s.subtype && (
                          <span className="text-xs ml-1 capitalize" style={{ color: "#8A8FA8" }}>
                            · {s.subtype.replace(/_/g, " ")}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {s.feeling_before && s.feeling_after && (
                          <span className="text-xs" style={{ color: "#8A8FA8" }}>
                            {s.feeling_before} → {s.feeling_after}
                          </span>
                        )}
                        <span className="text-xs font-semibold tabular-nums" style={{ color: INDIGO }}>
                          {formatDuration(s.duration_seconds)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Week view */}
            {week && (
              <WeekView
                week={week}
                onNavigate={(d) => setSelectedDate(d)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      ) : null}

      <AnimatePresence>{toast && <Toast msg={toast.msg} type={toast.type} />}</AnimatePresence>
    </div>
  );
}
