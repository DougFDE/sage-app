"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, CheckCircle, RotateCcw, Calendar, CalendarRange, X } from "lucide-react";
import { api } from "@/lib/api";
import { SKILL_META, SkillName } from "@/types";

interface XpGain {
  skill: SkillName;
  xp: number;
  leveled_up: boolean;
  new_level: number;
  title?: string;
}

interface QuestUpdate {
  quest_id: string;
  title: string;
  skill: SkillName;
  progress: number;
  completed: boolean;
  boss_name?: string;
  current_hp?: number;
  max_hp?: number;
}

interface DayResult {
  date: string;
  day_label: string;
  xp_gained: XpGain[];
  quests_updated: QuestUpdate[];
}

interface NutritionItem {
  food_name: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
}

interface Message {
  id: string;
  role: "user" | "sage";
  content: string;
  xp_gained?: XpGain[];
  quests_updated?: QuestUpdate[];
  days_logged?: DayResult[];
  needs_clarification?: boolean;
  pending_parse?: object;
  nutrition_items?: NutritionItem[];
  timestamp: Date;
}

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function formatDateLabel(iso: string) {
  const d = new Date(iso + "T12:00:00");
  const today = todayISO();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yISO = yesterday.toISOString().split("T")[0];
  if (iso === today) return "Today";
  if (iso === yISO) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function SageAvatar() {
  return (
    <div
      className="w-7 h-7 shrink-0 flex items-center justify-center rounded-lg text-xs font-bold"
      style={{
        background: "rgba(212,175,55,0.15)",
        border: "1px solid rgba(212,175,55,0.4)",
        color: "#D4AF37",
      }}
    >
      S
    </div>
  );
}

function XpGainCard({ gains }: { gains: XpGain[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 24, delay: 0.2 }}
      className="flex flex-wrap gap-2 mt-2"
    >
      {gains.map((gain) => {
        const meta = SKILL_META[gain.skill];
        return (
          <div
            key={gain.skill}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5"
            style={{ background: `${meta.color}12`, border: `1px solid ${meta.color}33` }}
          >
            <span className="text-sm">{meta.icon}</span>
            <div>
              <div className="text-xs font-bold tabular-nums" style={{ color: meta.color }}>
                +{gain.xp} XP
              </div>
              {gain.leveled_up && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-xs font-semibold"
                  style={{ color: "#D4AF37" }}
                >
                  LEVEL UP → {gain.new_level}
                </motion.div>
              )}
            </div>
          </div>
        );
      })}
    </motion.div>
  );
}

function QuestUpdateCard({ updates }: { updates: QuestUpdate[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.35 }}
      className="flex flex-col gap-1.5 mt-2"
    >
      {updates.map((q) => {
        const meta = SKILL_META[q.skill];
        const pct = Math.round(q.progress * 100);
        const isBoss = q.max_hp != null;
        return (
          <div
            key={q.quest_id}
            className="rounded-lg px-3 py-2"
            style={{
              background: q.completed ? `${meta.color}18` : "rgba(18,21,28,0.8)",
              border: `1px solid ${q.completed ? meta.color + "55" : "rgba(255,255,255,0.06)"}`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: q.completed ? meta.color : "#D0D4E0" }}>
                {isBoss ? `⚔ ${q.boss_name || q.title}` : q.title}
              </span>
              {q.completed ? (
                <span className="text-xs font-bold" style={{ color: meta.color }}>COMPLETE</span>
              ) : (
                <span className="text-xs tabular-nums" style={{ color: "#8A8FA8" }}>
                  {isBoss ? `${q.current_hp} HP left` : `${pct}%`}
                </span>
              )}
            </div>
            {!q.completed && (
              <div className="mt-1.5 h-1 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: meta.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            )}
          </div>
        );
      })}
    </motion.div>
  );
}

function BulkResultCard({ days }: { days: DayResult[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="flex flex-col gap-2 mt-2"
    >
      {days.map((day) => {
        const dayTotal = day.xp_gained.reduce((s, g) => s + g.xp, 0);
        return (
          <div
            key={day.date}
            className="rounded-lg px-3 py-2"
            style={{ background: "rgba(212,175,55,0.06)", border: "1px solid rgba(212,175,55,0.15)" }}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold" style={{ color: "#D4AF37" }}>{day.day_label}</span>
              {dayTotal > 0 && (
                <span className="text-xs tabular-nums" style={{ color: "#8A8FA8" }}>+{dayTotal} XP</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {day.xp_gained.map((g) => {
                const meta = SKILL_META[g.skill];
                return (
                  <span
                    key={g.skill}
                    className="text-xs rounded px-1.5 py-0.5 font-medium"
                    style={{ background: `${meta.color}18`, color: meta.color }}
                  >
                    {meta.icon} +{g.xp}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </motion.div>
  );
}

function NutritionCard({ items }: { items: NutritionItem[] }) {
  const totals = items.reduce(
    (acc, i) => ({
      calories: acc.calories + (i.calories ?? 0),
      protein_g: acc.protein_g + (i.protein_g ?? 0),
      carbs_g: acc.carbs_g + (i.carbs_g ?? 0),
      fat_g: acc.fat_g + (i.fat_g ?? 0),
      fiber_g: acc.fiber_g + (i.fiber_g ?? 0),
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 }}
      className="mt-2 rounded-xl px-3 py-2.5"
      style={{ background: "rgba(34,197,94,0.06)", border: "1px solid rgba(34,197,94,0.2)" }}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <span className="text-xs">🥗</span>
        <span className="text-xs font-semibold" style={{ color: "#22c55e" }}>Nutrition logged</span>
      </div>
      {/* Item list */}
      <div className="space-y-0.5 mb-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-center justify-between text-xs">
            <span style={{ color: "#D0D4E0" }}>{item.food_name}</span>
            {item.calories != null && (
              <span style={{ color: "#8A8FA8" }}>{Math.round(item.calories)} cal</span>
            )}
          </div>
        ))}
      </div>
      {/* Totals */}
      <div className="flex gap-3 pt-2 text-xs" style={{ borderTop: "1px solid rgba(34,197,94,0.15)" }}>
        <span style={{ color: "#22c55e" }}><b>{Math.round(totals.calories)}</b> cal</span>
        <span style={{ color: "#8A8FA8" }}>{Math.round(totals.protein_g)}g P</span>
        <span style={{ color: "#8A8FA8" }}>{Math.round(totals.carbs_g)}g C</span>
        <span style={{ color: "#8A8FA8" }}>{Math.round(totals.fat_g)}g F</span>
        {totals.fiber_g > 0 && (
          <span style={{ color: "#8A8FA8" }}>{Math.round(totals.fiber_g)}g fiber</span>
        )}
      </div>
    </motion.div>
  );
}

function ConfirmButtons({
  pendingParse,
  onConfirm,
  onRetry,
  disabled,
}: {
  pendingParse: object;
  onConfirm: (pending: object) => void;
  onRetry: () => void;
  disabled: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="flex gap-2 mt-3"
    >
      <button
        onClick={() => onConfirm(pendingParse)}
        disabled={disabled}
        className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-opacity"
        style={{
          background: "rgba(34,197,94,0.15)",
          border: "1px solid rgba(34,197,94,0.35)",
          color: "#22C55E",
          opacity: disabled ? 0.4 : 1,
        }}
      >
        <CheckCircle size={13} />
        Looks right
      </button>
      <button
        onClick={onRetry}
        disabled={disabled}
        className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-opacity"
        style={{
          background: "rgba(139,92,246,0.12)",
          border: "1px solid rgba(139,92,246,0.3)",
          color: "#A78BFA",
          opacity: disabled ? 0.4 : 1,
        }}
      >
        <RotateCcw size={13} />
        Let me re-explain
      </button>
    </motion.div>
  );
}

function LevelUpOverlay({ gain, onDismiss }: { gain: XpGain; onDismiss: () => void }) {
  const meta = SKILL_META[gain.skill];
  useEffect(() => {
    const t = setTimeout(onDismiss, 3500);
    return () => clearTimeout(t);
  }, [onDismiss]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(10,11,15,0.85)", backdropFilter: "blur(8px)" }}
      onClick={onDismiss}
    >
      <motion.div
        initial={{ scale: 0.5, y: 40 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="text-center px-8 relative"
      >
        {[1, 2, 3].map((i) => (
          <motion.div
            key={i}
            className="absolute inset-0 rounded-full"
            style={{ border: `2px solid ${meta.color}`, opacity: 0 }}
            animate={{ scale: [1, 2.5 + i * 0.5], opacity: [0.6, 0] }}
            transition={{ duration: 1, delay: i * 0.15, ease: "easeOut" }}
          />
        ))}
        <div className="text-5xl mb-3">{meta.icon}</div>
        <div className="text-xs font-bold tracking-widest uppercase mb-1" style={{ color: meta.color }}>
          {meta.label}
        </div>
        <motion.div
          initial={{ scale: 0.8 }}
          animate={{ scale: [0.8, 1.15, 1] }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="text-6xl font-bold mb-2"
          style={{ color: "#D4AF37" }}
        >
          {gain.new_level}
        </motion.div>
        <div className="text-2xl font-bold mb-1" style={{ color: "#F0F0F0" }}>LEVEL UP</div>
        {gain.title && <div className="text-sm" style={{ color: "#8A8FA8" }}>{gain.title}</div>}
        <div className="text-xs mt-4" style={{ color: "#8A8FA844" }}>tap to continue</div>
      </motion.div>
    </motion.div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2">
      <SageAvatar />
      <div
        className="rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1"
        style={{ background: "rgba(18,21,28,0.9)", border: "1px solid rgba(212,175,55,0.1)" }}
      >
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: "#D4AF37" }}
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 0.8, delay: i * 0.15, repeat: Infinity }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "sage",
      content: "What did you get up to today? Log anything — gym, code session, a solid 8 hours of sleep. Or use Week Recap to dump the whole week at once.",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [levelUpGain, setLevelUpGain] = useState<XpGain | null>(null);

  // Date picker state
  const [logDate, setLogDate] = useState(todayISO());
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Week recap mode
  const [bulkMode, setBulkMode] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function checkLevelUps(xpGained: XpGain[]) {
    const leveledUp = xpGained?.find((g) => g.leveled_up);
    if (leveledUp) setLevelUpGain(leveledUp);
  }

  function addSageMessage(partial: Partial<Message>) {
    const msg: Message = {
      id: Date.now().toString() + "-sage",
      role: "sage",
      content: "",
      timestamp: new Date(),
      ...partial,
    };
    setMessages((prev) => [...prev, msg]);
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;

    const dateLabel = formatDateLabel(logDate);
    const userContent = logDate !== todayISO() ? `[${dateLabel}] ${text}` : text;

    setMessages((prev) => [...prev, {
      id: Date.now().toString(),
      role: "user",
      content: userContent,
      timestamp: new Date(),
    }]);
    setInput("");
    setLoading(true);

    try {
      if (bulkMode) {
        const res: any = await api.bulkLog(text);
        addSageMessage({
          content: res.sage_reply,
          days_logged: res.days_logged,
        });
        // Check any level-ups across all days
        for (const day of res.days_logged ?? []) {
          checkLevelUps(day.xp_gained);
        }
      } else {
        const dateToSend = logDate !== todayISO() ? logDate : undefined;
        const res: any = await api.sendLog(text, dateToSend);
        if (res.needs_clarification) {
          addSageMessage({
            content: res.sage_reply,
            needs_clarification: true,
            pending_parse: res.pending_parse,
          });
        } else {
          addSageMessage({
            content: res.sage_reply,
            xp_gained: res.xp_gained,
            quests_updated: res.quests_updated?.filter((q: QuestUpdate) => q.progress > 0 || q.completed),
            nutrition_items: res.nutrition_logged ? res.nutrition_items : undefined,
          });
          checkLevelUps(res.xp_gained ?? []);
        }
      }
    } catch {
      addSageMessage({ content: "Something went wrong connecting to the server. Try again." });
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  async function handleConfirm(pendingParse: object) {
    setLoading(true);
    setMessages((prev) =>
      prev.map((m, i) => i === prev.length - 1 ? { ...m, needs_clarification: false } : m)
    );
    try {
      const res: any = await api.confirmLog(pendingParse);
      addSageMessage({
        content: res.sage_reply,
        xp_gained: res.xp_gained,
        quests_updated: res.quests_updated?.filter((q: QuestUpdate) => q.progress > 0 || q.completed),
      });
      checkLevelUps(res.xp_gained ?? []);
    } catch {
      addSageMessage({ content: "Confirmation failed. Try logging again." });
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleRetry() {
    setMessages((prev) =>
      prev.map((m, i) => i === prev.length - 1 ? { ...m, needs_clarification: false } : m)
    );
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const isBackdated = logDate !== todayISO();

  return (
    <>
      <AnimatePresence>
        {levelUpGain && (
          <LevelUpOverlay gain={levelUpGain} onDismiss={() => setLevelUpGain(null)} />
        )}
      </AnimatePresence>

      <div className="flex flex-col h-[calc(100vh-64px-24px)]">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 flex items-center justify-center rounded-xl font-bold"
              style={{
                background: "rgba(212,175,55,0.15)",
                border: "1px solid rgba(212,175,55,0.4)",
                color: "#D4AF37",
              }}
            >
              S
            </div>
            <div>
              <div className="font-semibold text-sm" style={{ color: "#F0F0F0" }}>SAGE</div>
              <div className="text-xs" style={{ color: "#22C55E" }}>Online</div>
            </div>
          </div>

          {/* Week Recap toggle */}
          <button
            onClick={() => { setBulkMode(!bulkMode); setShowDatePicker(false); }}
            className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all"
            style={{
              background: bulkMode ? "rgba(212,175,55,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${bulkMode ? "rgba(212,175,55,0.5)" : "rgba(255,255,255,0.08)"}`,
              color: bulkMode ? "#D4AF37" : "#8A8FA8",
            }}
          >
            <CalendarRange size={13} />
            Week Recap
          </button>
        </div>

        {/* Mode banner */}
        <AnimatePresence>
          {bulkMode && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-3 rounded-xl px-3 py-2 text-xs"
              style={{ background: "rgba(212,175,55,0.08)", border: "1px solid rgba(212,175,55,0.2)", color: "#D4AF37" }}
            >
              Week Recap mode — describe what you did across multiple days. SAGE will split it into separate day entries automatically.
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto space-y-4 pb-2">
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className={`flex items-end gap-2 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
              >
                {msg.role === "sage" && <SageAvatar />}
                <div className="max-w-[80%]">
                  <div
                    className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user" ? "rounded-br-sm" : "rounded-bl-sm"
                    }`}
                    style={
                      msg.role === "user"
                        ? { background: "rgba(212,175,55,0.15)", border: "1px solid rgba(212,175,55,0.25)", color: "#F0F0F0" }
                        : { background: "rgba(18,21,28,0.9)", border: "1px solid rgba(212,175,55,0.1)", color: "#D0D4E0" }
                    }
                  >
                    {msg.content}
                  </div>

                  {msg.xp_gained && msg.xp_gained.length > 0 && (
                    <XpGainCard gains={msg.xp_gained} />
                  )}

                  {msg.quests_updated && msg.quests_updated.length > 0 && (
                    <QuestUpdateCard updates={msg.quests_updated} />
                  )}

                  {msg.days_logged && msg.days_logged.length > 0 && (
                    <BulkResultCard days={msg.days_logged} />
                  )}

                  {msg.nutrition_items && msg.nutrition_items.length > 0 && (
                    <NutritionCard items={msg.nutrition_items} />
                  )}

                  {msg.needs_clarification && msg.pending_parse && (
                    <ConfirmButtons
                      pendingParse={msg.pending_parse}
                      onConfirm={handleConfirm}
                      onRetry={handleRetry}
                      disabled={loading}
                    />
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {loading && <TypingIndicator />}
          <div ref={bottomRef} />
        </div>

        {/* Date picker (single-entry mode only) */}
        <AnimatePresence>
          {showDatePicker && !bulkMode && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 flex items-center gap-2"
            >
              <input
                type="date"
                value={logDate}
                max={todayISO()}
                onChange={(e) => setLogDate(e.target.value)}
                className="rounded-xl px-3 py-1.5 text-xs outline-none"
                style={{
                  background: "rgba(18,21,28,0.9)",
                  border: "1px solid rgba(212,175,55,0.3)",
                  color: "#F0F0F0",
                  colorScheme: "dark",
                }}
              />
              <span className="text-xs" style={{ color: "#8A8FA8" }}>
                {formatDateLabel(logDate)}
              </span>
              {isBackdated && (
                <button onClick={() => { setLogDate(todayISO()); }} style={{ color: "#8A8FA8" }}>
                  <X size={13} />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Input bar */}
        <div
          className="mt-1 rounded-2xl p-2"
          style={{ background: "rgba(18,21,28,0.9)", border: `1px solid ${isBackdated ? "rgba(212,175,55,0.4)" : "rgba(212,175,55,0.2)"}` }}
        >
          {/* Backdated label */}
          {isBackdated && !bulkMode && (
            <div className="px-2 pt-1 pb-0 text-xs font-medium" style={{ color: "#D4AF37" }}>
              Logging for {formatDateLabel(logDate)}
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                bulkMode
                  ? "Monday I hit the gym and coded for 2 hours. Tuesday slept 9hrs..."
                  : "Log anything... gym, code session, sleep, meals"
              }
              rows={bulkMode ? 4 : 1}
              className="flex-1 bg-transparent text-sm resize-none outline-none leading-relaxed px-2 py-1.5"
              style={{ color: "#F0F0F0", maxHeight: bulkMode ? 200 : 120, minHeight: 36 }}
            />

            <div className="flex flex-col items-center gap-1.5 pb-0.5">
              {/* Date picker toggle (single mode only) */}
              {!bulkMode && (
                <button
                  onClick={() => setShowDatePicker(!showDatePicker)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors"
                  title="Change date"
                  style={{
                    background: isBackdated ? "rgba(212,175,55,0.2)" : "rgba(255,255,255,0.04)",
                    color: isBackdated ? "#D4AF37" : "#8A8FA8",
                    border: `1px solid ${isBackdated ? "rgba(212,175,55,0.4)" : "rgba(255,255,255,0.08)"}`,
                  }}
                >
                  <Calendar size={13} />
                </button>
              )}

              {/* Send button */}
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={handleSend}
                disabled={!input.trim() || loading}
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl transition-colors"
                style={{
                  background: input.trim() && !loading ? "rgba(212,175,55,0.9)" : "rgba(212,175,55,0.15)",
                  color: input.trim() && !loading ? "#0A0B0F" : "#D4AF3755",
                }}
              >
                <Send size={16} strokeWidth={2.5} />
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
