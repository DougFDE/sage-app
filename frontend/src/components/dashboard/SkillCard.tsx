"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { XpBar } from "@/components/ui/XpBar";
import { SkillName, SkillData, SKILL_META } from "@/types";

// Skills that have a dedicated detail page
const SKILL_ROUTES: Partial<Record<SkillName, string>> = {
  fitness: "/fitness",
  nutrition: "/nutrition",
  mindfulness: "/mindfulness",
  reading: "/reading",
  sleep: "/sleep",
};

interface SkillCardProps {
  skill: SkillName;
  data: SkillData;
  index: number;
}

export function SkillCard({ skill, data, index }: SkillCardProps) {
  const meta = SKILL_META[skill];
  const href = SKILL_ROUTES[skill];

  const card = (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07, duration: 0.4 }}
      whileHover={{ scale: 1.02, y: -2 }}
      className={`relative rounded-xl p-4 ${href ? "cursor-pointer" : "cursor-default"}`}
      style={{
        background: "rgba(18, 21, 28, 0.8)",
        border: `1px solid ${meta.color}22`,
        backdropFilter: "blur(8px)",
        boxShadow: `0 0 20px ${meta.color}0A`,
      }}
    >
      {/* Top row */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">{meta.icon}</span>
          <span
            className="text-xs font-semibold tracking-widest uppercase"
            style={{ color: meta.color }}
          >
            {meta.label}
          </span>
        </div>
        <div className="text-right">
          <div
            className="text-2xl font-bold tabular-nums"
            style={{ color: meta.color, lineHeight: 1 }}
          >
            {data.level}
          </div>
          <div className="text-xs" style={{ color: "#8A8FA8" }}>
            LVL
          </div>
        </div>
      </div>

      {/* Title */}
      <div
        className="text-xs mb-3 truncate"
        style={{ color: "#8A8FA8" }}
        title={data.title}
      >
        {data.title}
      </div>

      {/* XP bar */}
      <XpBar
        current={data.xp_into_level}
        max={data.xp_needed}
        color={meta.color}
        height={5}
      />

      {/* Corner glow accent */}
      <div
        className="absolute top-0 right-0 w-16 h-16 rounded-tr-xl rounded-bl-full opacity-10 pointer-events-none"
        style={{ background: meta.color }}
      />

      {/* Clickable indicator */}
      {href && (
        <div className="absolute bottom-2 right-3 text-xs opacity-30" style={{ color: meta.color }}>
          →
        </div>
      )}
    </motion.div>
  );

  if (href) {
    return <Link href={href} className="block">{card}</Link>;
  }
  return card;
}
