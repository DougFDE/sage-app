"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────
interface GymSetData {
  set_number: number;
  weight_lbs: number | null;
  reps: number;
  estimated_1rm: number | null;
}

interface GymExercise {
  name: string;
  sets: GymSetData[];
  is_pr: boolean;
}

interface GymSession {
  session_id: string;
  date: string;
  exercises: GymExercise[];
}

interface PR {
  exercise_name: string;
  weight_lbs: number | null;
  reps: number;
  estimated_1rm: number | null;
  achieved_at: string;
}

interface Run {
  strava_id: string;
  name: string | null;
  date: string;
  distance_miles: number;
  moving_time_seconds: number;
  elapsed_time_formatted: string;
  pace_formatted: string;
  elevation_gain_ft: number;
  location: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function formatDate(iso: string) {
  return new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
  });
}

function capitalize(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Sub-components ─────────────────────────────────────────────────────────

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="px-5 py-2 text-sm font-semibold rounded-xl transition-all"
      style={{
        background: active ? "rgba(239,68,68,0.15)" : "transparent",
        border: `1px solid ${active ? "rgba(239,68,68,0.4)" : "rgba(255,255,255,0.06)"}`,
        color: active ? "#EF4444" : "#8A8FA8",
      }}
    >
      {children}
    </button>
  );
}

function PRBoard({ prs }: { prs: PR[] }) {
  if (prs.length === 0) {
    return (
      <div className="text-center py-8" style={{ color: "#8A8FA8" }}>
        <div className="text-2xl mb-2">🏆</div>
        <div className="text-sm">No PRs yet. Log a lift to get started.</div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {prs.map((pr, i) => (
        <motion.div
          key={pr.exercise_name}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className="rounded-xl p-3"
          style={{ background: "rgba(18,21,28,0.9)", border: "1px solid rgba(239,68,68,0.15)" }}
        >
          <div className="text-xs font-semibold mb-1 truncate" style={{ color: "#EF4444" }}>
            {capitalize(pr.exercise_name)}
          </div>
          <div className="text-xl font-bold tabular-nums" style={{ color: "#F0F0F0" }}>
            {pr.weight_lbs ? `${pr.weight_lbs} lbs` : "Bodyweight"}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            {pr.reps} rep{pr.reps !== 1 ? "s" : ""}
            {pr.estimated_1rm && pr.reps > 1 && (
              <span> · {pr.estimated_1rm} e1RM</span>
            )}
          </div>
          <div className="text-xs mt-1" style={{ color: "#8A8FA850" }}>
            {formatDate(pr.achieved_at)}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function SessionHistory({ sessions }: { sessions: GymSession[] }) {
  const [expanded, setExpanded] = useState<string | null>(sessions[0]?.session_id ?? null);

  if (sessions.length === 0) {
    return (
      <div className="text-center py-8" style={{ color: "#8A8FA8" }}>
        <div className="text-2xl mb-2">💪</div>
        <div className="text-sm">No sessions yet. Log a gym session in chat.</div>
        <div className="text-xs mt-1" style={{ color: "#8A8FA860" }}>Try: "bench 3x5 at 185, squats 3x8 at 225"</div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sessions.map((session) => {
        const isOpen = expanded === session.session_id;
        const totalSets = session.exercises.reduce((s, e) => s + e.sets.length, 0);
        const hasPR = session.exercises.some((e) => e.is_pr);

        return (
          <motion.div
            key={session.session_id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl overflow-hidden"
            style={{ border: "1px solid rgba(239,68,68,0.12)", background: "rgba(18,21,28,0.8)" }}
          >
            {/* Session header */}
            <button
              className="w-full flex items-center justify-between px-4 py-3 text-left"
              onClick={() => setExpanded(isOpen ? null : session.session_id)}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
                    {formatDate(session.date)}
                  </span>
                  {hasPR && (
                    <span
                      className="text-xs px-1.5 py-0.5 rounded font-bold"
                      style={{ background: "rgba(212,175,55,0.2)", color: "#D4AF37" }}
                    >
                      PR
                    </span>
                  )}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
                  {session.exercises.length} exercise{session.exercises.length !== 1 ? "s" : ""} · {totalSets} sets
                </div>
              </div>
              <span style={{ color: "#8A8FA8", transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>
                ▾
              </span>
            </button>

            {/* Exercises */}
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div
                    className="px-4 pb-4 space-y-4"
                    style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}
                  >
                    {session.exercises.map((exercise) => (
                      <div key={exercise.name} className="pt-3">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-bold uppercase tracking-wide" style={{ color: "#EF4444" }}>
                            {capitalize(exercise.name)}
                          </span>
                          {exercise.is_pr && (
                            <span className="text-xs px-1.5 py-0.5 rounded font-bold" style={{ background: "rgba(212,175,55,0.15)", color: "#D4AF37" }}>
                              🏆 PR
                            </span>
                          )}
                        </div>

                        {/* Sets table */}
                        <div className="space-y-1">
                          {exercise.sets.map((set) => (
                            <div
                              key={set.set_number}
                              className="flex items-center gap-3 rounded-lg px-3 py-1.5 text-xs"
                              style={{ background: "rgba(255,255,255,0.03)" }}
                            >
                              <span style={{ color: "#8A8FA8", width: 20 }}>
                                {set.set_number}
                              </span>
                              <span className="font-semibold tabular-nums" style={{ color: "#F0F0F0", width: 80 }}>
                                {set.weight_lbs ? `${set.weight_lbs} lbs` : "BW"}
                              </span>
                              <span style={{ color: "#D0D4E0" }}>
                                {set.reps} rep{set.reps !== 1 ? "s" : ""}
                              </span>
                              {set.estimated_1rm && set.reps > 1 && (
                                <span className="ml-auto" style={{ color: "#8A8FA8" }}>
                                  e1RM {set.estimated_1rm}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}
    </div>
  );
}

function RunHistory({ runs, onSync, syncing }: { runs: Run[]; onSync: () => void; syncing: boolean }) {
  if (runs.length === 0) {
    return (
      <div
        className="rounded-2xl p-8 text-center"
        style={{ background: "rgba(18,21,28,0.8)", border: "1px dashed rgba(239,68,68,0.2)" }}
      >
        <div className="text-4xl mb-3">🏃</div>
        <div className="text-sm font-semibold mb-1" style={{ color: "#F0F0F0" }}>
          No runs synced yet
        </div>
        <div className="text-xs mb-4" style={{ color: "#8A8FA8" }}>
          Pull your runs from Strava to see pace, distance, elevation, and more.
        </div>
        <motion.button
          whileTap={{ scale: 0.95 }}
          onClick={onSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          style={{
            background: syncing ? "rgba(252,76,2,0.08)" : "rgba(252,76,2,0.15)",
            border: "1px solid rgba(252,76,2,0.4)",
            color: "#FC4C02",
            opacity: syncing ? 0.6 : 1,
          }}
        >
          <span>⚡</span> {syncing ? "Syncing..." : "Sync Strava"}
        </motion.button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {runs.map((run, i) => (
        <motion.div
          key={run.strava_id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04 }}
          className="rounded-xl px-4 py-3"
          style={{ background: "rgba(18,21,28,0.9)", border: "1px solid rgba(239,68,68,0.12)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate" style={{ color: "#F0F0F0" }}>
                {run.name || "Run"}
              </div>
              <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
                {formatDate(run.date)}{run.location ? ` · ${run.location}` : ""}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg font-bold tabular-nums" style={{ color: "#EF4444" }}>
                {run.distance_miles} mi
              </div>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>{run.pace_formatted}</div>
            </div>
          </div>

          <div className="flex gap-4 mt-2">
            <div>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>Time</div>
              <div className="text-xs font-semibold tabular-nums" style={{ color: "#D0D4E0" }}>
                {run.elapsed_time_formatted}
              </div>
            </div>
            {run.elevation_gain_ft > 0 && (
              <div>
                <div className="text-xs" style={{ color: "#8A8FA8" }}>Elevation</div>
                <div className="text-xs font-semibold tabular-nums" style={{ color: "#D0D4E0" }}>
                  +{run.elevation_gain_ft} ft
                </div>
              </div>
            )}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function FitnessPage() {
  const [tab, setTab] = useState<"gym" | "running">("gym");
  const [sessions, setSessions] = useState<GymSession[]>([]);
  const [prs, setPRs] = useState<PR[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  async function handleSync() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res: any = await api.syncStrava();
      setSyncMsg(`Synced ${res.added} new run${res.added !== 1 ? "s" : ""}.`);
      // Reload runs
      const runData = await api.getRuns() as Run[];
      setRuns(runData);
    } catch (e: any) {
      setSyncMsg("Sync failed — check your Strava connection.");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [gymData, prData, runData] = await Promise.all([
          api.getGymHistory() as Promise<GymSession[]>,
          api.getGymPRs() as Promise<PR[]>,
          api.getRuns() as Promise<Run[]>,
        ]);
        setSessions(gymData);
        setPRs(prData);
        setRuns(runData);
      } catch (e) {
        console.error("Failed to load fitness data", e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 flex items-center justify-center rounded-xl text-xl"
          style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)" }}
        >
          🏋️
        </div>
        <div>
          <div className="font-bold" style={{ color: "#EF4444" }}>Fitness</div>
          <div className="text-xs" style={{ color: "#8A8FA8" }}>Gym sessions and runs</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <TabButton active={tab === "gym"} onClick={() => setTab("gym")}>
          💪 Gym
        </TabButton>
        <TabButton active={tab === "running"} onClick={() => setTab("running")}>
          🏃 Running
        </TabButton>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="text-sm" style={{ color: "#8A8FA8" }}>Loading...</div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {tab === "gym" ? (
            <motion.div
              key="gym"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* PR Board */}
              <section>
                <div className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
                  Personal Records
                </div>
                <PRBoard prs={prs} />
              </section>

              {/* Session History */}
              <section>
                <div className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
                  Session History
                </div>
                <SessionHistory sessions={sessions} />
              </section>
            </motion.div>
          ) : (
            <motion.div
              key="running"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-4"
            >
              {/* Sync bar */}
              <div className="flex items-center justify-between">
                <div className="text-xs" style={{ color: "#8A8FA8" }}>
                  {syncMsg || `${runs.length} run${runs.length !== 1 ? "s" : ""} synced`}
                </div>
                {runs.length > 0 && (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={handleSync}
                    disabled={syncing}
                    className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                    style={{
                      background: "rgba(252,76,2,0.1)",
                      border: "1px solid rgba(252,76,2,0.3)",
                      color: "#FC4C02",
                      opacity: syncing ? 0.5 : 1,
                    }}
                  >
                    ⚡ {syncing ? "Syncing..." : "Sync Strava"}
                  </motion.button>
                )}
              </div>
              <RunHistory runs={runs} onSync={handleSync} syncing={syncing} />
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
