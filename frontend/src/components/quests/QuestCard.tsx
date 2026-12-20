"use client";

import { motion } from "framer-motion";
import { Quest, SKILL_META } from "@/types";

interface QuestCardProps {
  quest: Quest;
  index: number;
}

function BossHpBar({ current, max, color }: { current: number; max: number; color: string }) {
  const pct = (current / max) * 100;
  const hpColor =
    pct > 60 ? "#22C55E" : pct > 30 ? "#F59E0B" : "#EF4444";

  return (
    <div className="mt-3">
      <div className="flex justify-between mb-1">
        <span className="text-xs tracking-widest uppercase" style={{ color: "#8A8FA8" }}>
          Boss HP
        </span>
        <span className="text-xs tabular-nums" style={{ color: hpColor }}>
          {current} / {max}
        </span>
      </div>
      <div
        className="w-full rounded-full overflow-hidden"
        style={{ height: 8, background: "rgba(255,255,255,0.06)" }}
      >
        <motion.div
          className="h-full rounded-full"
          style={{
            background: `linear-gradient(90deg, ${hpColor}99, ${hpColor})`,
            boxShadow: `0 0 8px ${hpColor}88`,
          }}
          initial={{ width: "100%" }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}

export function QuestCard({ quest, index }: QuestCardProps) {
  const meta = SKILL_META[quest.skill];
  const isBoss = quest.quest_type === "boss";
  const progressPct = quest.progress * 100;

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.08, duration: 0.35 }}
      className="rounded-xl p-4 relative overflow-hidden"
      style={{
        background: isBoss
          ? "linear-gradient(135deg, rgba(18,21,28,0.95), rgba(30,15,15,0.95))"
          : "rgba(18, 21, 28, 0.7)",
        border: isBoss
          ? "1px solid rgba(239,68,68,0.3)"
          : `1px solid ${meta.color}18`,
        boxShadow: isBoss ? "0 0 20px rgba(239,68,68,0.08)" : "none",
      }}
    >
      {/* Boss indicator */}
      {isBoss && (
        <div
          className="absolute top-0 right-0 text-xs font-bold px-2 py-0.5 rounded-bl-lg tracking-widest"
          style={{
            background: "rgba(239,68,68,0.2)",
            color: "#EF4444",
            fontSize: 9,
          }}
        >
          BOSS FIGHT
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {isBoss && quest.boss_name && (
            <div
              className="text-xs mb-1 font-semibold tracking-widest uppercase"
              style={{ color: "#EF444488" }}
            >
              {quest.boss_name}
            </div>
          )}
          <div
            className="font-semibold text-sm truncate"
            style={{ color: "#F0F0F0" }}
          >
            {quest.title}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            {quest.description}
          </div>
        </div>

        {/* XP badge */}
        <div
          className="shrink-0 text-xs font-bold px-2 py-1 rounded-lg tabular-nums"
          style={{
            background: `${meta.color}18`,
            color: meta.color,
            border: `1px solid ${meta.color}33`,
          }}
        >
          +{quest.xp_reward} XP
        </div>
      </div>

      {/* Progress or Boss HP */}
      {isBoss && quest.max_hp && quest.current_hp !== undefined ? (
        <BossHpBar current={quest.current_hp} max={quest.max_hp} color={meta.color} />
      ) : (
        <div className="mt-3">
          <div className="flex justify-between mb-1">
            <span className="text-xs" style={{ color: "#8A8FA8" }}>
              {quest.target}
            </span>
            <span
              className="text-xs tabular-nums font-medium"
              style={{ color: meta.color }}
            >
              {Math.round(progressPct)}%
            </span>
          </div>
          <div
            className="w-full rounded-full overflow-hidden"
            style={{ height: 4, background: "rgba(255,255,255,0.06)" }}
          >
            <motion.div
              className="h-full rounded-full"
              style={{
                background: `linear-gradient(90deg, ${meta.color}88, ${meta.color})`,
              }}
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 1, ease: "easeOut", delay: index * 0.08 }}
            />
          </div>
        </div>
      )}

      {/* Skill tag */}
      <div className="mt-2 flex items-center gap-1">
        <span>{meta.icon}</span>
        <span className="text-xs tracking-wider uppercase" style={{ color: `${meta.color}88` }}>
          {meta.label}
        </span>
      </div>
    </motion.div>
  );
}
