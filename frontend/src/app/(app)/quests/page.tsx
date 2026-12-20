"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { QuestCard } from "@/components/quests/QuestCard";
import { useQuests } from "@/lib/hooks";
import { Quest, SkillName, SKILL_META } from "@/types";
import { Swords, RefreshCw } from "lucide-react";

const SKILL_FILTERS: { label: string; value: SkillName | "all" }[] = [
  { label: "All", value: "all" },
  { label: "💪", value: "fitness" },
  { label: "💻", value: "code" },
  { label: "💼", value: "career" },
  { label: "🌙", value: "sleep" },
  { label: "📚", value: "reading" },
  { label: "🤝", value: "social" },
  { label: "💰", value: "finance" },
  { label: "🥗", value: "nutrition" },
];

export default function QuestsPage() {
  const [filter, setFilter] = useState<SkillName | "all">("all");
  const [generating, setGenerating] = useState(false);
  const { data: allQuests, loading, refetch } = useQuests();

  const bossQuests = allQuests.filter(
    (q) => q.quest_type === "boss" && (filter === "all" || q.skill === filter)
  );
  const weeklyQuests = allQuests.filter(
    (q) => q.quest_type === "weekly" && (filter === "all" || q.skill === filter)
  );
  const sideQuests = allQuests.filter(
    (q) => q.quest_type === "side" && (filter === "all" || q.skill === filter)
  );

  async function handleGenerate() {
    setGenerating(true);
    try {
      const { api } = await import("@/lib/api");
      await api.generateWeeklyQuests();
      await refetch();
    } catch {
      // dev: ignore
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold" style={{ color: "#F0F0F0" }}>
            Quest Board
          </h1>
          <p className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            {allQuests.length} active quests
          </p>
        </div>
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={handleGenerate}
          disabled={generating}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl"
          style={{
            background: "rgba(212,175,55,0.1)",
            border: "1px solid rgba(212,175,55,0.25)",
            color: "#D4AF37",
          }}
        >
          <motion.div
            animate={generating ? { rotate: 360 } : { rotate: 0 }}
            transition={{ duration: 0.8, repeat: generating ? Infinity : 0, ease: "linear" }}
          >
            <RefreshCw size={13} />
          </motion.div>
          Generate
        </motion.button>
      </div>

      {/* Skill filter tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {SKILL_FILTERS.map(({ label, value }) => {
          const active = filter === value;
          const color =
            value === "all" ? "#D4AF37" : SKILL_META[value as SkillName]?.color;
          return (
            <motion.button
              key={value}
              whileTap={{ scale: 0.92 }}
              onClick={() => setFilter(value)}
              className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
              style={{
                background: active ? `${color}22` : "rgba(18,21,28,0.7)",
                border: active ? `1px solid ${color}55` : "1px solid rgba(255,255,255,0.06)",
                color: active ? color : "#8A8FA8",
              }}
            >
              {label}
            </motion.button>
          );
        })}
      </div>

      {/* Boss Fights */}
      <AnimatePresence mode="wait">
        {bossQuests.length > 0 && (
          <motion.section
            key="boss"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="flex items-center gap-2 mb-3">
              <Swords size={14} style={{ color: "#EF4444" }} />
              <span
                className="text-xs font-bold tracking-widest uppercase"
                style={{ color: "#EF4444" }}
              >
                Boss Fights
              </span>
            </div>
            <div className="space-y-3">
              {bossQuests.map((q, i) => (
                <QuestCard key={q.id} quest={q} index={i} />
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Weekly Missions */}
      {weeklyQuests.length > 0 && (
        <section>
          <div
            className="text-xs font-bold tracking-widest uppercase mb-3"
            style={{ color: "#8A8FA8" }}
          >
            Weekly Missions
          </div>
          <div className="space-y-3">
            {weeklyQuests.map((q, i) => (
              <QuestCard key={q.id} quest={q} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Side Quests */}
      {sideQuests.length > 0 && (
        <section>
          <div
            className="text-xs font-bold tracking-widest uppercase mb-3"
            style={{ color: "#8A8FA8" }}
          >
            Side Quests
          </div>
          <div className="space-y-3">
            {sideQuests.map((q, i) => (
              <QuestCard key={q.id} quest={q} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Empty state */}
      {allQuests.filter((q) => filter === "all" || q.skill === filter).length === 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center py-16"
        >
          <div className="text-4xl mb-3">🏕️</div>
          <div className="text-sm font-semibold mb-1" style={{ color: "#F0F0F0" }}>
            No quests here
          </div>
          <div className="text-xs" style={{ color: "#8A8FA8" }}>
            Generate new weekly missions to get started
          </div>
        </motion.div>
      )}
    </div>
  );
}
