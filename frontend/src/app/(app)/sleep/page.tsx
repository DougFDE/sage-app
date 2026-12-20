"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "@/lib/api";

const SLEEP_COLOR  = "#A855F7";
const SLEEP_DIM    = "rgba(168,85,247,0.12)";
const SLEEP_BORDER = "rgba(168,85,247,0.28)";
const CARD_BG      = "rgba(18,21,28,0.9)";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SleepLogEntry {
  id: string;
  sleep_date: string;
  bedtime: string | null;
  wake_time: string | null;
  duration_minutes: number;
  is_nap: boolean;
  wake_quality: number | null;
  wake_quality_label: string | null;
  notes: string | null;
  source: string;
  created_at: string;
}

interface DayData {
  date: string;
  day_label: string;
  night_hours: number;
  night_minutes: number;
  nap_minutes: number;
  wake_quality: number | null;
  wake_quality_label: string | null;
  hit_target: boolean;
  logs: SleepLogEntry[];
}

interface WeekData {
  start: string;
  end: string;
  days: DayData[];
  avg_hours: number | null;
  target_hours: number;
  target_hit_count: number;
  nights_logged: number;
  sleep_debt_hours: number;
  streak: number;
  insight: string;
}

interface MonthDay {
  date: string;
  night_hours: number;
  has_data: boolean;
  has_nap: boolean;
  wake_quality: number | null;
  hit_target: boolean;
}

interface MonthData {
  year: number;
  month: number;
  target_hours: number;
  days: MonthDay[];
  first_weekday: number;
}

interface SleepTarget {
  target_hours: number;
  target_bedtime: string | null; // "HH:MM"
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const WAKE_QUALITY = [
  { value: 1, emoji: "😴", label: "Groggy" },
  { value: 2, emoji: "😐", label: "Okay" },
  { value: 3, emoji: "🙂", label: "Refreshed" },
  { value: 4, emoji: "⚡", label: "Energized" },
];

const WAKE_COLORS: Record<number, string> = {
  1: "#EF4444",
  2: "#F97316",
  3: "#22C55E",
  4: SLEEP_COLOR,
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function fmtDateRange(start: string, end: string): string {
  const s = new Date(start + "T12:00:00");
  const e = new Date(end + "T12:00:00");
  const sLabel = `${MONTH_NAMES[s.getMonth()]} ${s.getDate()}`;
  const eLabel = s.getMonth() === e.getMonth()
    ? String(e.getDate())
    : `${MONTH_NAMES[e.getMonth()]} ${e.getDate()}`;
  return `${sLabel} – ${eLabel}`;
}

// End-of-week (Sunday) for a given date string
function weekEndFor(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  const dow = d.getDay(); // 0=Sun
  const daysToSunday = dow === 0 ? 0 : 7 - dow;
  d.setDate(d.getDate() + daysToSunday);
  return d.toISOString().slice(0, 10);
}

function fmtHours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function calcDurationMinutes(bedtime: string, wakeTime: string): number {
  const [bh, bm] = bedtime.split(":").map(Number);
  const [wh, wm] = wakeTime.split(":").map(Number);
  let diff = wh * 60 + wm - (bh * 60 + bm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

function timeStrToISO(dateStr: string, timeStr: string): string {
  // dateStr: YYYY-MM-DD, timeStr: HH:MM
  return `${dateStr}T${timeStr}:00`;
}

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DAY_ABBR = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

interface ScoreBreakdown {
  total: number;
  duration: number;   // out of 40
  quality: number;    // out of 30
  consistency: number; // out of 30 (weekly) or bedtime adherence (daily, out of 20)
}

function computeWeeklyScore(week: WeekData): ScoreBreakdown | null {
  if (week.nights_logged === 0) return null;

  const duration = Math.round(Math.min((week.avg_hours ?? 0) / week.target_hours, 1.0) * 40);

  const qualityNights = week.days.filter((d) => d.night_minutes > 0 && d.wake_quality !== null);
  const quality = qualityNights.length > 0
    ? Math.round(((qualityNights.reduce((s, d) => s + (d.wake_quality ?? 1), 0) / qualityNights.length) - 1) / 3 * 30)
    : 15;

  const bedtimeMins: number[] = [];
  for (const day of week.days) {
    for (const log of day.logs) {
      if (!log.is_nap && log.bedtime) {
        const d = new Date(log.bedtime);
        const m = d.getUTCHours() * 60 + d.getUTCMinutes();
        bedtimeMins.push(m < 360 ? m + 1440 : m);
      }
    }
  }
  let consistency = 30;
  if (bedtimeMins.length >= 2) {
    const avg = bedtimeMins.reduce((a, b) => a + b) / bedtimeMins.length;
    const sd = Math.sqrt(bedtimeMins.reduce((s, t) => s + (t - avg) ** 2, 0) / bedtimeMins.length);
    consistency = Math.round(Math.max(0, 30 - (sd / 90) * 30));
  }

  const total = Math.min(100, Math.max(0, duration + quality + consistency));
  return { total, duration, quality, consistency };
}

// Daily score: duration 50pts + quality 30pts + bedtime adherence 20pts
function computeDailyScore(
  nightMinutes: number,
  targetHours: number,
  wakeQuality: number | null,
  bedtimeStr: string | null,
  targetBedtime: string | null,
): ScoreBreakdown {
  const duration = Math.round(Math.min((nightMinutes / 60) / targetHours, 1.0) * 50);

  const quality = wakeQuality !== null
    ? Math.round(((wakeQuality - 1) / 3) * 30)
    : 0;

  let adherence = 0;
  if (targetBedtime && bedtimeStr) {
    const [th, tm] = targetBedtime.split(":").map(Number);
    const bd = new Date(bedtimeStr);
    // Use UTC hours — backend stores bedtimes as UTC, target is also clock-face HH:MM
    let diff = (bd.getUTCHours() * 60 + bd.getUTCMinutes()) - (th * 60 + tm);
    if (diff < -12 * 60) diff += 24 * 60;
    if (diff > 12 * 60) diff -= 24 * 60;
    adherence = (-120 <= diff && diff <= 30) ? 20 : (-180 <= diff && diff <= 90) ? 10 : 0;
  }

  const total = Math.min(100, duration + quality + adherence);
  return { total, duration, quality, consistency: adherence };
}

function scoreColor(score: number): string {
  if (score >= 80) return "#22C55E";
  if (score >= 60) return "#F97316";
  return "#EF4444";
}

// ── Tab button ─────────────────────────────────────────────────────────────────

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="px-5 py-2 text-sm font-semibold rounded-xl transition-all"
      style={{
        background: active ? SLEEP_DIM : "transparent",
        border: `1px solid ${active ? SLEEP_BORDER : "rgba(255,255,255,0.06)"}`,
        color: active ? SLEEP_COLOR : "#8A8FA8",
      }}
    >
      {children}
    </button>
  );
}

// ── Quick Log Form ─────────────────────────────────────────────────────────────

function QuickLogForm({
  onLogged,
}: {
  onLogged: (xp: number, leveled: boolean) => void;
}) {
  const [isNap, setIsNap]       = useState(false);
  const [sleepDate, setSleepDate] = useState(yesterdayStr());
  const [bedtime, setBedtime]   = useState("");
  const [wakeTime, setWakeTime] = useState("");
  const [manualHours, setManualHours] = useState("");
  const [quality, setQuality]   = useState<number | null>(null);
  const [notes, setNotes]       = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [toast, setToast]       = useState<string | null>(null);

  const hasTimes  = bedtime && wakeTime;
  const durationMin = hasTimes ? calcDurationMinutes(bedtime, wakeTime) : null;
  const manualMin = manualHours ? Math.round(parseFloat(manualHours) * 60) : null;
  const totalMin  = durationMin ?? manualMin ?? null;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const handleSubmit = async () => {
    if (!totalMin || totalMin <= 0) {
      showToast("Enter a bedtime + wake time or hours slept.");
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        duration_minutes: totalMin,
        is_nap: isNap,
        sleep_date: sleepDate,
        source: "manual",
      };
      if (quality) body.wake_quality = quality;
      if (notes.trim()) body.notes = notes.trim();
      if (hasTimes) {
        body.bedtime = timeStrToISO(sleepDate, bedtime);
        // wake_time date: if wake is before bedtime on the clock, it's the next day
        const [bh] = bedtime.split(":").map(Number);
        const [wh] = wakeTime.split(":").map(Number);
        const wakeDate = wh < bh
          ? (() => { const d = new Date(sleepDate); d.setDate(d.getDate() + 1); return d.toISOString().slice(0,10); })()
          : sleepDate;
        body.wake_time = timeStrToISO(wakeDate, wakeTime);
      }

      const res = await api.logSleep(body) as { xp_earned: number; xp_result: { leveled_up: boolean } };
      showToast(`+${res.xp_earned} XP — sleep logged!`);
      onLogged(res.xp_earned, res.xp_result.leveled_up);

      // Reset form
      setBedtime("");
      setWakeTime("");
      setManualHours("");
      setQuality(null);
      setNotes("");
      setShowNotes(false);
      setSleepDate(yesterdayStr());
      setIsNap(false);
    } catch {
      showToast("Failed to log sleep. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="rounded-2xl p-5 mb-5"
      style={{ background: CARD_BG, border: `1px solid ${SLEEP_BORDER}` }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-semibold" style={{ color: SLEEP_COLOR }}>
          {isNap
            ? "💤 Log a Nap"
            : sleepDate === todayStr()
            ? "🌙 Log Tonight's Sleep"
            : sleepDate === yesterdayStr()
            ? "🌙 Log Last Night's Sleep"
            : `🌙 Log Sleep — ${sleepDate}`}
        </span>
        <button
          onClick={() => setIsNap(!isNap)}
          className="text-xs px-3 py-1 rounded-full transition-all"
          style={{
            background: isNap ? SLEEP_DIM : "rgba(255,255,255,0.05)",
            color: isNap ? SLEEP_COLOR : "#8A8FA8",
            border: `1px solid ${isNap ? SLEEP_BORDER : "rgba(255,255,255,0.08)"}`,
          }}
        >
          {isNap ? "Nap" : "Nap?"}
        </button>
      </div>

      {/* Date picker */}
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs" style={{ color: "#8A8FA8" }}>Date</span>
        <input
          type="date"
          value={sleepDate}
          max={todayStr()}
          onChange={(e) => setSleepDate(e.target.value)}
          onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker(); } catch {} }}
          className="text-xs rounded-lg px-3 py-1.5"
          style={{
            background: "rgba(255,255,255,0.05)",
            border: `1px solid rgba(255,255,255,0.1)`,
            color: "#F0F0F0",
            colorScheme: "dark",
            cursor: "pointer",
          }}
        />
      </div>

      {/* Quick duration presets */}
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs" style={{ color: "#8A8FA8" }}>Quick:</span>
        {isNap
          ? [20, 30, 45, 60].map((mins) => {
              const val = String(mins / 60);
              const active = manualHours === val && !bedtime;
              return (
                <button
                  key={mins}
                  onClick={() => { setManualHours(val); setBedtime(""); setWakeTime(""); }}
                  className="px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                  style={{
                    background: active ? SLEEP_DIM : "rgba(255,255,255,0.05)",
                    border: `1px solid ${active ? SLEEP_BORDER : "rgba(255,255,255,0.08)"}`,
                    color: active ? SLEEP_COLOR : "#8A8FA8",
                  }}
                >
                  {mins}m
                </button>
              );
            })
          : [6, 7, 7.5, 8, 9].map((h) => {
              const active = manualHours === String(h) && !bedtime;
              return (
                <button
                  key={h}
                  onClick={() => { setManualHours(String(h)); setBedtime(""); setWakeTime(""); }}
                  className="px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                  style={{
                    background: active ? SLEEP_DIM : "rgba(255,255,255,0.05)",
                    border: `1px solid ${active ? SLEEP_BORDER : "rgba(255,255,255,0.08)"}`,
                    color: active ? SLEEP_COLOR : "#8A8FA8",
                  }}
                >
                  {h}h
                </button>
              );
            })}
      </div>

      {/* Time inputs */}
      <div className="flex items-center gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <div className="text-xs mb-1" style={{ color: "#8A8FA8" }}>Bedtime</div>
          <input
            type="time"
            value={bedtime}
            onChange={(e) => setBedtime(e.target.value)}
            onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker(); } catch {} }}
            className="w-full rounded-xl px-3 py-2.5 text-sm"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: `1px solid ${bedtime ? SLEEP_BORDER : "rgba(255,255,255,0.1)"}`,
              color: "#F0F0F0",
              colorScheme: "dark",
              cursor: "pointer",
            }}
          />
        </div>

        <div className="text-xs mt-4" style={{ color: "#8A8FA8" }}>→</div>

        <div className="flex-1 min-w-0">
          <div className="text-xs mb-1" style={{ color: "#8A8FA8" }}>Wake up</div>
          <input
            type="time"
            value={wakeTime}
            onChange={(e) => setWakeTime(e.target.value)}
            onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker(); } catch {} }}
            className="w-full rounded-xl px-3 py-2.5 text-sm"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: `1px solid ${wakeTime ? SLEEP_BORDER : "rgba(255,255,255,0.1)"}`,
              color: "#F0F0F0",
              colorScheme: "dark",
              cursor: "pointer",
            }}
          />
        </div>

        {/* Computed duration badge */}
        <div className="mt-4 text-sm font-bold whitespace-nowrap" style={{ color: durationMin ? SLEEP_COLOR : "#4B5563", minWidth: 44 }}>
          {durationMin ? fmtHours(durationMin) : "—"}
        </div>
      </div>

      {/* Manual hours fallback */}
      {!hasTimes && (
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xs" style={{ color: "#8A8FA8" }}>Or just hours slept:</span>
          <input
            type="number"
            min="0.5"
            max="24"
            step="0.5"
            placeholder="e.g. 7.5"
            value={manualHours}
            onChange={(e) => setManualHours(e.target.value)}
            className="w-24 rounded-xl px-3 py-2 text-sm"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: `1px solid ${manualHours ? SLEEP_BORDER : "rgba(255,255,255,0.1)"}`,
              color: "#F0F0F0",
            }}
          />
        </div>
      )}

      {/* Wake quality (skip for naps) */}
      {!isNap && (
        <div className="mb-4">
          <div className="text-xs mb-2" style={{ color: "#8A8FA8" }}>How did you wake up?</div>
          <div className="flex gap-2">
            {WAKE_QUALITY.map((q) => (
              <button
                key={q.value}
                onClick={() => setQuality(quality === q.value ? null : q.value)}
                className="flex-1 min-w-0 flex flex-col items-center gap-1 py-2 rounded-xl transition-all text-xs"
                style={{
                  background: quality === q.value ? `${WAKE_COLORS[q.value]}22` : "rgba(255,255,255,0.04)",
                  border: `1px solid ${quality === q.value ? WAKE_COLORS[q.value] : "rgba(255,255,255,0.08)"}`,
                  color: quality === q.value ? WAKE_COLORS[q.value] : "#8A8FA8",
                }}
              >
                <span className="text-base">{q.emoji}</span>
                <span>{q.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Notes toggle */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setShowNotes(!showNotes)}
          className="text-xs"
          style={{ color: "#8A8FA8" }}
        >
          {showNotes ? "− Notes" : "+ Notes"}
        </button>

        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleSubmit}
          disabled={saving || !totalMin}
          className="px-5 py-2 rounded-xl text-sm font-bold transition-all"
          style={{
            background: totalMin ? SLEEP_COLOR : "rgba(255,255,255,0.06)",
            color: totalMin ? "#0a0b0f" : "#4B5563",
          }}
        >
          {saving ? "Saving…" : "Log Sleep"}
        </motion.button>
      </div>

      <AnimatePresence>
        {showNotes && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 overflow-hidden"
          >
            <textarea
              rows={3}
              placeholder="Anything that affected your sleep…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-sm resize-none"
              style={{
                background: "rgba(255,255,255,0.05)",
                border: `1px solid rgba(255,255,255,0.1)`,
                color: "#F0F0F0",
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="mt-3 text-center text-xs py-2 rounded-xl"
            style={{
              background: toast.includes("Failed") ? "rgba(239,68,68,0.15)" : "rgba(168,85,247,0.15)",
              color: toast.includes("Failed") ? "#EF4444" : SLEEP_COLOR,
              border: `1px solid ${toast.includes("Failed") ? "rgba(239,68,68,0.3)" : SLEEP_BORDER}`,
            }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Insight Card ──────────────────────────────────────────────────────────────

function InsightCard({ text }: { text: string }) {
  return (
    <div
      className="rounded-2xl px-5 py-4 mb-5"
      style={{ background: SLEEP_DIM, border: `1px solid ${SLEEP_BORDER}` }}
    >
      <div className="flex items-start gap-3">
        <span className="text-lg mt-0.5">🔮</span>
        <p className="text-sm leading-relaxed" style={{ color: "#C4B5FD" }}>
          {text}
        </p>
      </div>
    </div>
  );
}

// ── Score Pill with hover breakdown ───────────────────────────────────────────

function ScorePill({ score }: { score: ScoreBreakdown }) {
  const [open, setOpen] = useState(false);
  const c = scoreColor(score.total);
  return (
    <div
      style={{ position: "relative" }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div
        onClick={() => setOpen((v) => !v)}
        style={{
          background: `${c}18`,
          border: `1px solid ${c}44`,
          borderRadius: 12,
          padding: "6px 14px",
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        <span style={{ fontSize: 20, fontWeight: 700, color: c }}>{score.total}</span>
        <span style={{ fontSize: 11, color: "#8A8FA8", marginLeft: 4 }}>/ 100</span>
      </div>
      {open && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            zIndex: 20,
            paddingTop: 8,
          }}
        >
        <div
          style={{
            background: "#1a1d26",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 12,
            padding: "12px 16px",
            width: 240,
            boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "#8A8FA8", marginBottom: 10 }}>Score breakdown</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              { icon: "⏱", label: "Duration",    pts: score.duration,    max: 40 },
              { icon: "⭐", label: "Quality",     pts: score.quality,     max: 30 },
              { icon: "🕐", label: "Consistency", pts: score.consistency, max: 30 },
            ].map(({ icon, label, pts, max }) => (
              <div key={label} style={{ display: "grid", gridTemplateColumns: "80px 1fr 36px", alignItems: "center", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <span style={{ fontSize: 12, lineHeight: 1, width: 16, textAlign: "center", flexShrink: 0 }}>{icon}</span>
                  <span style={{ fontSize: 11, lineHeight: 1, color: "#C4B5FD" }}>{label}</span>
                </div>
                <div style={{ height: 5, background: "rgba(255,255,255,0.08)", borderRadius: 3, overflow: "hidden" }}>
                  <div style={{ width: `${(pts / max) * 100}%`, height: "100%", background: scoreColor(Math.round((pts / max) * 100)), borderRadius: 3 }} />
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#F0F0F0", textAlign: "right" }}>{pts}/{max}</span>
              </div>
            ))}
          </div>
        </div>
        </div>
      )}
    </div>
  );
}

// ── Week Bar Chart ─────────────────────────────────────────────────────────────

function WeekChart({
  week,
  prevWeekAvg,
  onDayClick,
}: {
  week: WeekData;
  prevWeekAvg: number | null;
  onDayClick: (day: DayData) => void;
}) {
  const CHART_H   = 160; // total chart area height in px
  const MAX_H     = 10;  // hours that fills the full chart
  const GRID_HOURS = [4, 6, 8];

  const toY = (hours: number) => Math.round((hours / MAX_H) * CHART_H);

  if (week.nights_logged === 0) {
    return (
      <div
        className="rounded-2xl p-5"
        style={{ background: CARD_BG, border: `1px solid rgba(255,255,255,0.06)`, textAlign: "center" }}
      >
        <div style={{ fontSize: 40, marginBottom: 12 }}>🌙</div>
        <div style={{ fontSize: 15, fontWeight: 600, color: "#F0F0F0", marginBottom: 6 }}>No sleep logged this week</div>
        <div style={{ fontSize: 13, color: "#8A8FA8", lineHeight: 1.6 }}>
          Log your first night above to start tracking your sleep patterns and score.
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl p-5"
      style={{ background: CARD_BG, border: `1px solid rgba(255,255,255,0.06)` }}
    >
      {/* Summary pills */}
      {(() => {
        const score = computeWeeklyScore(week);
        const delta = week.avg_hours !== null && prevWeekAvg !== null
          ? week.avg_hours - prevWeekAvg : null;
        return (
          <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
            {/* Sleep score with breakdown tooltip */}
            {score !== null && <ScorePill score={score} />}
            {/* Avg + delta */}
            {week.avg_hours !== null && (
              <div style={{ background: SLEEP_DIM, border: `1px solid ${SLEEP_BORDER}`, borderRadius: 12, padding: "6px 14px" }}>
                <span style={{ fontSize: 20, fontWeight: 700, color: SLEEP_COLOR }}>{week.avg_hours.toFixed(1)}h</span>
                <span style={{ fontSize: 11, color: "#8A8FA8", marginLeft: 4 }}>avg / night</span>
                {delta !== null && (
                  <span style={{ fontSize: 11, marginLeft: 6, color: delta >= 0 ? "#22C55E" : "#EF4444", fontWeight: 600 }}>
                    {delta >= 0 ? "+" : ""}{delta.toFixed(1)}h
                  </span>
                )}
              </div>
            )}
            {/* Nights on goal */}
            <div style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12, padding: "6px 14px" }}>
              <span style={{ fontSize: 20, fontWeight: 700, color: "#F0F0F0" }}>{week.target_hit_count}</span>
              <span style={{ fontSize: 20, fontWeight: 400, color: "#4B5563" }}>/{week.nights_logged}</span>
              <span style={{ fontSize: 11, color: "#8A8FA8", marginLeft: 4 }}>on goal</span>
            </div>
            {/* Streak */}
            {week.streak > 0 && (
              <div style={{ background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)", borderRadius: 12, padding: "6px 14px" }}>
                <span style={{ fontSize: 14 }}>🔥</span>
                <span style={{ fontSize: 20, fontWeight: 700, color: "#FBBf24", marginLeft: 2 }}>{week.streak}</span>
                <span style={{ fontSize: 11, color: "#8A8FA8", marginLeft: 4 }}>night streak</span>
              </div>
            )}
            {/* Sleep debt */}
            {week.sleep_debt_hours >= 0.5 && (
              <div style={{ background: "rgba(192,132,252,0.08)", border: "1px solid rgba(192,132,252,0.2)", borderRadius: 12, padding: "6px 14px" }}>
                <span style={{ fontSize: 20, fontWeight: 700, color: "#C084FC" }}>{week.sleep_debt_hours.toFixed(1)}h</span>
                <span style={{ fontSize: 11, color: "#8A8FA8", marginLeft: 4 }}>sleep debt</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* Chart area: Y-axis labels + bars side by side */}
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>

        {/* Y-axis labels */}
        <div style={{ width: 24, height: CHART_H, position: "relative", flexShrink: 0 }}>
          {GRID_HOURS.map((h) => (
            <div
              key={h}
              style={{
                position: "absolute",
                bottom: toY(h) - 7,
                right: 0,
                fontSize: 9,
                color: h === week.target_hours ? SLEEP_COLOR : "#4B5563",
                fontWeight: h === week.target_hours ? 700 : 400,
              }}
            >
              {h}h
            </div>
          ))}
        </div>

        {/* Bar columns with grid lines behind them */}
        <div style={{ flex: 1, minWidth: 0, height: CHART_H, position: "relative" }}>

          {/* Grid lines */}
          {GRID_HOURS.map((h) => (
            <div
              key={h}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: toY(h),
                height: 1,
                background: h === week.target_hours
                  ? "rgba(168,85,247,0.45)"
                  : "rgba(255,255,255,0.06)",
                zIndex: 0,
              }}
            />
          ))}

          {/* Target label */}
          <div
            style={{
              position: "absolute",
              right: 0,
              bottom: toY(week.target_hours) + 3,
              fontSize: 9,
              color: SLEEP_COLOR,
              fontWeight: 700,
              zIndex: 1,
            }}
          >
            goal
          </div>

          {/* Bar columns */}
          {(() => {
            const maxNight = Math.max(...week.days.map((d) => d.night_hours));
            return (
          <div style={{ display: "flex", gap: 5, height: "100%", alignItems: "flex-end", position: "relative", zIndex: 1 }}>
            {week.days.map((day) => {
              const hasData = day.night_minutes > 0;
              const hasNap  = day.nap_minutes > 0;
              const isBest  = hasData && day.night_hours === maxNight && week.nights_logged > 1;
              const nightH  = hasData ? Math.max(6, toY(Math.min(day.night_hours, MAX_H))) : 0;
              const napH    = hasNap  ? Math.max(4, toY(Math.min(day.nap_minutes / 60, MAX_H))) : 0;
              const qData   = day.wake_quality ? WAKE_QUALITY.find((q) => q.value === day.wake_quality) : null;

              // Solid colours — no transparency so bars are always visible
              const barBg = !hasData
                ? "rgba(255,255,255,0.05)"
                : day.hit_target
                ? `linear-gradient(180deg, ${SLEEP_COLOR} 0%, #7C3AED 100%)`
                : "linear-gradient(180deg, #6D28D9 0%, #4C1D95 100%)";

              return (
                <div
                  key={day.date}
                  onClick={() => hasData && onDayClick(day)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    cursor: hasData ? "pointer" : "default",
                    height: "100%",
                    justifyContent: "flex-end",
                  }}
                >
                  {/* Crown for best night */}
                  {isBest && (
                    <div style={{ textAlign: "center", fontSize: 12, lineHeight: 1, marginBottom: 2 }}>👑</div>
                  )}
                  {/* Bar + nap stacked */}
                  <div style={{ width: "100%", position: "relative" }}>
                    {/* Nap strip on top */}
                    {hasNap && (
                      <div
                        style={{
                          width: "100%",
                          height: napH,
                          background: "rgba(192,132,252,0.6)",
                          borderRadius: "5px 5px 0 0",
                          marginBottom: 2,
                        }}
                      />
                    )}
                    {/* Night bar */}
                    <div
                      style={{
                        width: "100%",
                        height: hasData ? nightH : CHART_H * 0.06,
                        background: barBg,
                        borderRadius: hasNap ? "0 0 5px 5px" : "5px 5px 5px 5px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                      }}
                    >
                      {/* Hours inside bar — only if tall enough */}
                      {hasData && nightH >= 28 && (
                        <span style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: day.hit_target ? "#fff" : "rgba(255,255,255,0.7)",
                          userSelect: "none",
                        }}>
                          {day.night_hours % 1 === 0 ? `${day.night_hours}h` : `${day.night_hours.toFixed(1)}h`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
            );
          })()}
        </div>
      </div>

      {/* Day labels + quality row — below the chart */}
      <div style={{ display: "flex", gap: 5, marginTop: 8, paddingLeft: 32 }}>
        {week.days.map((day) => {
          const qData = day.wake_quality ? WAKE_QUALITY.find((q) => q.value === day.wake_quality) : null;
          return (
            <div
              key={day.date}
              style={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: day.hit_target ? SLEEP_COLOR : "#6B7280" }}>
                {day.day_label}
              </div>
              <div style={{ fontSize: 12, lineHeight: 1 }}>
                {qData?.emoji ?? <span style={{ color: "#3F3F46", fontSize: 10 }}>·</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: 16, marginTop: 14, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 10, height: 10, borderRadius: 2, background: SLEEP_COLOR }} />
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>Goal hit</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 10, height: 10, borderRadius: 2, background: "#6D28D9" }} />
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>Below goal</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 10, height: 6, borderRadius: 2, background: "rgba(192,132,252,0.6)" }} />
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>Nap</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          {WAKE_QUALITY.slice(0, 2).map(q => (
            <span key={q.value} style={{ fontSize: 11 }}>{q.emoji}</span>
          ))}
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>= wake quality</span>
        </div>
      </div>
    </div>
  );
}

// ── Day Detail Modal ───────────────────────────────────────────────────────────

function DayModal({ day, onClose, onDelete, targetHours, targetBedtime }: {
  day: DayData;
  onClose: () => void;
  onDelete: (id: string) => void;
  targetHours: number;
  targetBedtime: string | null;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const nights = day.logs.filter((l) => !l.is_nap);
  const naps   = day.logs.filter((l) => l.is_nap);
  const nightTotal = day.night_minutes / 60;
  const hitTarget = nightTotal >= targetHours;

  const primaryBedtime = nights.length > 0
    ? (nights.reduce((a, b) => a.duration_minutes > b.duration_minutes ? a : b)).bedtime
    : null;
  const dailyScore = day.night_minutes > 0
    ? computeDailyScore(day.night_minutes, targetHours, day.wake_quality, primaryBedtime, targetBedtime)
    : null;

  const readableDate = new Date(day.date + "T12:00:00").toLocaleDateString([], {
    month: "short", day: "numeric", year: "numeric",
  });

  const handleDelete = (id: string) => {
    if (confirmId === id) {
      onDelete(id);
      setConfirmId(null);
    } else {
      setConfirmId(id);
    }
  };

  const scoreRows = dailyScore ? [
    { icon: "⏱", label: "Duration", pts: dailyScore.duration,    max: 50 },
    { icon: "⭐", label: "Quality",  pts: dailyScore.quality,     max: 30 },
    ...(targetBedtime ? [{ icon: "🕐", label: "Bedtime", pts: dailyScore.consistency, max: 20 }] : []),
  ] : [];

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.65)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => { setConfirmId(null); onClose(); }}
    >
      <motion.div
        className="w-full max-w-md rounded-2xl"
        style={{ background: "#12151c", border: `1px solid ${SLEEP_BORDER}`, maxHeight: "80vh", display: "flex", flexDirection: "column" }}
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: "24px 24px 28px", overflowY: "auto" }}>
          {/* Header */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "#F0F0F0", lineHeight: 1.2 }}>{day.day_label}</div>
              <div style={{ fontSize: 13, color: "#8A8FA8", marginTop: 3 }}>{readableDate}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 2 }}>
              {hitTarget && (
                <span style={{ fontSize: 12, padding: "4px 10px", borderRadius: 20, background: `${SLEEP_COLOR}22`, color: SLEEP_COLOR, border: `1px solid ${SLEEP_BORDER}` }}>
                  🎯 Goal hit
                </span>
              )}
              <button onClick={onClose} style={{ color: "#6B7280", fontSize: 22, lineHeight: 1, background: "none", border: "none", cursor: "pointer" }}>×</button>
            </div>
          </div>

          {/* Night logs */}
          {nights.map((log) => {
            const q = WAKE_QUALITY.find((q) => q.value === log.wake_quality);
            const isConfirming = confirmId === log.id;
            return (
              <div key={log.id} style={{ marginBottom: 16 }}>
                {/* Duration — large and prominent */}
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 32, fontWeight: 700, color: "#F0F0F0", lineHeight: 1 }}>
                    {fmtHours(log.duration_minutes)}
                  </span>
                  <span style={{ fontSize: 13, color: "#8A8FA8" }}>night sleep</span>
                </div>

                {/* Time range */}
                {log.bedtime && log.wake_time && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <span style={{ fontSize: 15, color: "#C4B5FD", fontWeight: 600 }}>
                      {new Date(log.bedtime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}
                    </span>
                    <span style={{ fontSize: 13, color: "#4B5563" }}>→</span>
                    <span style={{ fontSize: 15, color: "#C4B5FD", fontWeight: 600 }}>
                      {new Date(log.wake_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}
                    </span>
                  </div>
                )}

                {/* Wake quality + notes row */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {q && (
                    <span style={{ fontSize: 13, padding: "3px 10px", borderRadius: 20, background: `${WAKE_COLORS[q.value]}18`, color: WAKE_COLORS[q.value], border: `1px solid ${WAKE_COLORS[q.value]}44` }}>
                      {q.emoji} {q.label}
                    </span>
                  )}
                  {log.notes && (
                    <span style={{ fontSize: 12, color: "#8A8FA8", fontStyle: "italic" }}>{log.notes}</span>
                  )}
                </div>

                {/* Delete */}
                <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
                  <button
                    onClick={() => handleDelete(log.id)}
                    style={{
                      fontSize: 12,
                      padding: "4px 12px",
                      borderRadius: 8,
                      cursor: "pointer",
                      border: `1px solid ${isConfirming ? "#EF4444" : "rgba(239,68,68,0.3)"}`,
                      background: isConfirming ? "#EF4444" : "transparent",
                      color: isConfirming ? "#fff" : "#EF4444",
                    }}
                  >
                    {isConfirming ? "Confirm delete" : "Delete"}
                  </button>
                </div>
              </div>
            );
          })}

          {/* Daily score section */}
          {dailyScore !== null && nights.length > 0 && (
            <>
              <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "4px 0 16px" }} />
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                {/* Big score */}
                <div style={{ textAlign: "center", minWidth: 52 }}>
                  <div style={{ fontSize: 30, fontWeight: 700, color: scoreColor(dailyScore.total), lineHeight: 1 }}>{dailyScore.total}</div>
                  <div style={{ fontSize: 10, color: "#6B7280", marginTop: 2 }}>/ 100</div>
                </div>
                {/* Breakdown bars */}
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
                  {scoreRows.map(({ icon, label, pts, max }) => (
                    <div key={label} style={{ display: "grid", gridTemplateColumns: "20px 60px 1fr 28px", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 11, textAlign: "center" }}>{icon}</span>
                      <span style={{ fontSize: 11, color: "#8A8FA8" }}>{label}</span>
                      <div style={{ height: 5, background: "rgba(255,255,255,0.08)", borderRadius: 3, overflow: "hidden" }}>
                        <div style={{ width: `${(pts / max) * 100}%`, height: "100%", background: scoreColor(Math.round((pts / max) * 100)), borderRadius: 3 }} />
                      </div>
                      <span style={{ fontSize: 10, color: "#6B7280", textAlign: "right" }}>{pts}/{max}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Naps */}
          {naps.length > 0 && (
            <>
              <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "16px 0" }} />
              {naps.map((log) => {
                const isConfirming = confirmId === log.id;
                return (
                  <div key={log.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <span style={{ fontSize: 15, fontWeight: 600, color: "#8A8FA8" }}>💤 </span>
                      <span style={{ fontSize: 15, fontWeight: 600, color: "#F0F0F0" }}>{fmtHours(log.duration_minutes)}</span>
                      <span style={{ fontSize: 13, color: "#8A8FA8", marginLeft: 6 }}>nap</span>
                    </div>
                    <button
                      onClick={() => handleDelete(log.id)}
                      style={{
                        fontSize: 12,
                        padding: "4px 12px",
                        borderRadius: 8,
                        cursor: "pointer",
                        border: `1px solid ${isConfirming ? "#EF4444" : "rgba(239,68,68,0.3)"}`,
                        background: isConfirming ? "#EF4444" : "transparent",
                        color: isConfirming ? "#fff" : "#EF4444",
                      }}
                    >
                      {isConfirming ? "Confirm" : "Delete"}
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {confirmId && (
            <div style={{ fontSize: 11, textAlign: "center", marginTop: 10, color: "#6B7280" }}>
              Tap again to confirm
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Month Calendar ────────────────────────────────────────────────────────────

function MonthCalendar({ data, onPrev, onNext, onDayClick, disableNext }: {
  data: MonthData;
  onPrev: () => void;
  onNext: () => void;
  onDayClick?: (date: string) => void;
  disableNext?: boolean;
}) {
  const today = todayStr();
  const maxH = data.target_hours + 2;

  // Build leading blank cells (first_weekday = 0 means Mon)
  const blanks = Array(data.first_weekday).fill(null);
  const allCells = [...blanks, ...data.days];

  return (
    <div className="rounded-2xl p-5" style={{ background: CARD_BG, border: `1px solid rgba(255,255,255,0.06)` }}>
      {/* Month navigation */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={onPrev} className="px-3 py-1 rounded-lg text-sm" style={{ color: "#8A8FA8" }}>
          ←
        </button>
        <span className="font-semibold" style={{ color: "#F0F0F0" }}>
          {MONTH_NAMES[data.month - 1]} {data.year}
        </span>
        <button
          onClick={onNext}
          disabled={disableNext}
          className="px-3 py-1 rounded-lg text-sm"
          style={{ color: disableNext ? "#2D3348" : "#8A8FA8" }}
        >
          →
        </button>
      </div>

      {/* Day headers */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }}>
        {DAY_ABBR.map((d) => (
          <div key={d} className="text-center text-xs" style={{ color: "#4B5563" }}>{d}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {allCells.map((cell, i) => {
          if (!cell) return <div key={`blank-${i}`} />;
          const day = cell as MonthDay;
          const isToday = day.date === today;
          const fillPct = day.has_data ? Math.min(1, day.night_hours / maxH) : 0;
          const alpha = Math.round(fillPct * 200 + 30);
          const hex = alpha.toString(16).padStart(2, "0");

          return (
            <div
              key={day.date}
              onClick={() => day.has_data && onDayClick?.(day.date)}
              className="rounded-lg flex flex-col items-center justify-center"
              style={{
                aspectRatio: "1",
                background: day.has_data ? `${SLEEP_COLOR}${hex}` : "rgba(255,255,255,0.03)",
                border: isToday ? `1px solid ${SLEEP_COLOR}` : "1px solid transparent",
                position: "relative",
                cursor: day.has_data ? "pointer" : "default",
              }}
            >
              <span className="text-xs" style={{ color: day.has_data ? "#fff" : "#4B5563", fontWeight: isToday ? 700 : 400 }}>
                {new Date(day.date + "T12:00:00").getDate()}
              </span>
              {day.has_data && day.wake_quality && (
                <span style={{ fontSize: 8, lineHeight: 1 }}>
                  {WAKE_QUALITY.find((q) => q.value === day.wake_quality)?.emoji}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-4 flex-wrap">
        <div className="flex items-center gap-1.5">
          <div style={{ width: 12, height: 12, borderRadius: 3, background: `${SLEEP_COLOR}66` }} />
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>Below goal</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div style={{ width: 12, height: 12, borderRadius: 3, background: SLEEP_COLOR }} />
          <span style={{ fontSize: 11, color: "#8A8FA8" }}>Goal hit</span>
        </div>
        <span style={{ fontSize: 11, color: "#8A8FA8" }}>Emoji = wake quality</span>
      </div>
    </div>
  );
}

// ── Targets Editor ─────────────────────────────────────────────────────────────

function TargetsTab({ target, onSaved }: {
  target: SleepTarget;
  onSaved: (t: SleepTarget) => void;
}) {
  const [hours, setHours] = useState(String(target.target_hours));
  const [bedtime, setBedtime] = useState(target.target_bedtime || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setHours(String(target.target_hours));
    setBedtime(target.target_bedtime || "");
  }, [target]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.setSleepTarget({
        target_hours: parseFloat(hours) || 8,
        target_bedtime: bedtime || undefined,
      }) as SleepTarget;
      onSaved(res);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  const HOUR_PRESETS = [6, 7, 7.5, 8, 8.5, 9];

  return (
    <div className="rounded-2xl p-5" style={{ background: CARD_BG, border: `1px solid rgba(255,255,255,0.06)` }}>
      <div className="text-sm font-semibold mb-4" style={{ color: "#F0F0F0" }}>Sleep Goals</div>

      {/* Duration target */}
      <div className="mb-5">
        <div className="text-xs mb-2" style={{ color: "#8A8FA8" }}>Target sleep duration</div>
        <div className="flex gap-2 flex-wrap mb-2">
          {HOUR_PRESETS.map((h) => (
            <button
              key={h}
              onClick={() => setHours(String(h))}
              className="px-3 py-1.5 rounded-xl text-sm transition-all"
              style={{
                background: hours === String(h) ? SLEEP_DIM : "rgba(255,255,255,0.05)",
                border: `1px solid ${hours === String(h) ? SLEEP_BORDER : "rgba(255,255,255,0.08)"}`,
                color: hours === String(h) ? SLEEP_COLOR : "#8A8FA8",
              }}
            >
              {h}h
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="4"
            max="12"
            step="0.5"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="w-24 rounded-xl px-3 py-2 text-sm"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: `1px solid ${SLEEP_BORDER}`,
              color: "#F0F0F0",
            }}
          />
          <span className="text-sm" style={{ color: "#8A8FA8" }}>hours</span>
        </div>
      </div>

      {/* Bedtime target */}
      <div className="mb-6">
        <div className="text-xs mb-1" style={{ color: "#8A8FA8" }}>Target bedtime (optional)</div>
        <div className="text-xs mb-2" style={{ color: "#4B5563" }}>
          Full XP if in bed within 2h before – 30min after. Partial XP within 3h before – 90min after.
        </div>
        <input
          type="time"
          value={bedtime}
          onChange={(e) => setBedtime(e.target.value)}
          onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker(); } catch {} }}
          className="rounded-xl px-3 py-2.5 text-sm"
          style={{
            background: "rgba(255,255,255,0.05)",
            border: `1px solid ${bedtime ? SLEEP_BORDER : "rgba(255,255,255,0.1)"}`,
            color: "#F0F0F0",
            colorScheme: "dark",
            cursor: "pointer",
          }}
        />
        {bedtime && (
          <div className="text-xs mt-2" style={{ color: "#8A8FA8" }}>
            Full XP window: {(() => {
              const [h, m] = bedtime.split(":").map(Number);
              const full2h = new Date(0, 0, 0, h - 2, m);
              const full30 = new Date(0, 0, 0, h, m + 30);
              const fmt = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
              return `${fmt(full2h)} – ${fmt(full30)}`;
            })()}
          </div>
        )}
      </div>

      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={handleSave}
        disabled={saving}
        className="w-full py-2.5 rounded-xl text-sm font-bold"
        style={{ background: SLEEP_COLOR, color: "#0a0b0f" }}
      >
        {saved ? "Saved ✓" : saving ? "Saving…" : "Save Goals"}
      </motion.button>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function SleepPage() {
  const [tab, setTab] = useState<"week" | "month" | "targets">("week");
  const [week, setWeek] = useState<WeekData | null>(null);
  const [month, setMonth] = useState<MonthData | null>(null);
  const [target, setTarget] = useState<SleepTarget>({ target_hours: 8, target_bedtime: null });
  const [loadingWeek, setLoadingWeek] = useState(true);
  const [selectedDay, setSelectedDay] = useState<DayData | null>(null);
  const [prevWeekAvg, setPrevWeekAvg] = useState<number | null>(null);

  // Month navigation state
  const [monthYear, setMonthYear] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  // Week navigation
  const [weekEnd, setWeekEnd] = useState(todayStr());

  const loadWeek = useCallback(async (endDate?: string) => {
    setLoadingWeek(true);
    try {
      // Compute previous week's end date
      const end = endDate ? new Date(endDate + "T12:00:00") : new Date();
      const prevEnd = new Date(end);
      prevEnd.setDate(prevEnd.getDate() - 7);
      const prevEndStr = prevEnd.toISOString().slice(0, 10);

      const [data, prevData] = await Promise.all([
        api.getSleepWeek(endDate) as Promise<WeekData>,
        api.getSleepWeek(prevEndStr).catch(() => null) as Promise<WeekData | null>,
      ]);
      setWeek(data);
      setTarget((prev) => ({ ...prev, target_hours: data.target_hours }));
      setPrevWeekAvg(prevData?.avg_hours ?? null);
    } catch { /* ignore */ } finally {
      setLoadingWeek(false);
    }
  }, []);

  const loadMonth = useCallback(async (year: number, month: number) => {
    try {
      const data = await api.getSleepMonth(year, month) as MonthData;
      setMonth(data);
    } catch { /* ignore */ }
  }, []);

  const loadTarget = useCallback(async () => {
    try {
      const t = await api.getSleepTarget() as SleepTarget;
      setTarget(t);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { loadWeek(weekEnd); loadTarget(); }, []);

  useEffect(() => {
    if (tab === "month") loadMonth(monthYear.year, monthYear.month);
  }, [tab, monthYear]);

  const handleLogged = (_xp: number, _leveled: boolean) => {
    loadWeek(weekEnd);
  };

  const handleMonthDayClick = async (dateStr: string) => {
    try {
      const endStr = weekEndFor(dateStr);
      const data = await api.getSleepWeek(endStr) as WeekData;
      const dayData = data.days.find((d) => d.date === dateStr);
      if (dayData && dayData.logs.length > 0) setSelectedDay(dayData);
    } catch { /* ignore */ }
  };

  const handleDeleteLog = async (id: string) => {
    try {
      await api.deleteSleepLog(id);
      setSelectedDay(null);
      loadWeek(weekEnd);
      loadMonth(monthYear.year, monthYear.month);
    } catch { /* ignore */ }
  };

  const prevWeek = () => {
    const d = new Date(weekEnd);
    d.setDate(d.getDate() - 7);
    const s = d.toISOString().slice(0, 10);
    setWeekEnd(s);
    loadWeek(s);
  };

  const nextWeek = () => {
    const d = new Date(weekEnd);
    d.setDate(d.getDate() + 7);
    const s = d.toISOString().slice(0, 10);
    if (s > todayStr()) return;
    setWeekEnd(s);
    loadWeek(s);
  };

  const avgHrs = week?.avg_hours ?? null;
  const nightsLogged = week?.nights_logged ?? 0;
  const totalLogged = week
    ? week.days.reduce((sum, d) => sum + (d.night_minutes > 0 ? 1 : 0), 0)
    : 0;

  return (
    <div className="min-h-screen" style={{ background: "#0a0b0f" }}>
      <div className="max-w-xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div
            className="w-10 h-10 flex items-center justify-center rounded-xl text-xl"
            style={{ background: SLEEP_DIM, border: `1px solid ${SLEEP_BORDER}` }}
          >
            🌙
          </div>
          <div>
            <div className="font-bold" style={{ color: SLEEP_COLOR }}>Sleep</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {avgHrs !== null ? `${avgHrs.toFixed(1)} hrs avg this week` : "No logs yet this week"}
              {nightsLogged > 0 && ` · ${nightsLogged} nights logged`}
            </div>
          </div>
        </div>

        {/* Quick log */}
        <QuickLogForm onLogged={handleLogged} />

        {/* Insight */}
        {week && week.nights_logged > 0 && (
          <InsightCard text={week.insight} />
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-5">
          <TabBtn active={tab === "week"} onClick={() => setTab("week")}>Week</TabBtn>
          <TabBtn active={tab === "month"} onClick={() => setTab("month")}>Month</TabBtn>
          <TabBtn active={tab === "targets"} onClick={() => setTab("targets")}>Goals</TabBtn>
        </div>

        {/* Tab content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
          >
            {tab === "week" && (
              <div>
                {/* Week navigation */}
                <div className="flex items-center justify-between mb-4">
                  <button onClick={prevWeek} className="text-sm px-3 py-1 rounded-lg" style={{ color: "#8A8FA8" }}>
                    ← Prev
                  </button>
                  <span className="text-xs" style={{ color: "#8A8FA8" }}>
                    {week ? fmtDateRange(week.start, week.end) : ""}
                  </span>
                  <button
                    onClick={nextWeek}
                    disabled={weekEnd >= todayStr()}
                    className="text-sm px-3 py-1 rounded-lg"
                    style={{ color: weekEnd >= todayStr() ? "#2D3348" : "#8A8FA8" }}
                  >
                    Next →
                  </button>
                </div>

                {loadingWeek ? (
                  <div className="text-center py-12" style={{ color: "#8A8FA8" }}>Loading…</div>
                ) : week ? (
                  <WeekChart week={week} prevWeekAvg={prevWeekAvg} onDayClick={setSelectedDay} />
                ) : (
                  <div className="text-center py-12 rounded-2xl" style={{ background: CARD_BG, border: `1px solid rgba(255,255,255,0.06)` }}>
                    <div className="text-2xl mb-2">🌙</div>
                    <div className="text-sm mb-3" style={{ color: "#8A8FA8" }}>Couldn't load sleep data</div>
                    <button
                      onClick={() => loadWeek(weekEnd)}
                      className="text-xs px-4 py-2 rounded-xl"
                      style={{ background: SLEEP_DIM, color: SLEEP_COLOR, border: `1px solid ${SLEEP_BORDER}` }}
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === "month" && (
              <div>
                {month ? (
                  <MonthCalendar
                    data={month}
                    onDayClick={handleMonthDayClick}
                    disableNext={(() => { const now = new Date(); return monthYear.year === now.getFullYear() && monthYear.month === now.getMonth() + 1; })()}
                    onPrev={() => {
                      const m = monthYear.month === 1 ? 12 : monthYear.month - 1;
                      const y = monthYear.month === 1 ? monthYear.year - 1 : monthYear.year;
                      setMonthYear({ year: y, month: m });
                    }}
                    onNext={() => {
                      const m = monthYear.month === 12 ? 1 : monthYear.month + 1;
                      const y = monthYear.month === 12 ? monthYear.year + 1 : monthYear.year;
                      setMonthYear({ year: y, month: m });
                    }}
                  />
                ) : (
                  <div className="text-center py-12" style={{ color: "#8A8FA8" }}>Loading…</div>
                )}
              </div>
            )}

            {tab === "targets" && (
              <TargetsTab target={target} onSaved={setTarget} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Day detail modal */}
      <AnimatePresence>
        {selectedDay && (
          <DayModal
            day={selectedDay}
            onClose={() => setSelectedDay(null)}
            onDelete={handleDeleteLog}
            targetHours={target.target_hours}
            targetBedtime={target.target_bedtime}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
