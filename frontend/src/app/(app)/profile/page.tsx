"use client";

import { motion } from "framer-motion";
import { XpBar } from "@/components/ui/XpBar";
import { useProfile } from "@/lib/hooks";
import { SkillName, SKILL_META } from "@/types";

export default function ProfilePage() {
  const { data: profile, loading } = useProfile();

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-sm" style={{ color: "#8A8FA8" }}>Loading...</div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header card */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl p-5 text-center"
        style={{
          background: "linear-gradient(135deg, rgba(18,21,28,0.95), rgba(26,22,10,0.95))",
          border: "1px solid rgba(212,175,55,0.25)",
        }}
      >
        {/* Abstract avatar */}
        <div
          className="w-16 h-16 rounded-2xl mx-auto mb-3 flex items-center justify-center text-2xl font-bold"
          style={{
            background: "rgba(212,175,55,0.12)",
            border: "2px solid rgba(212,175,55,0.4)",
            color: "#D4AF37",
          }}
        >
          {profile.name[0]}
        </div>
        <div className="text-xl font-bold mb-0.5" style={{ color: "#F0F0F0" }}>
          {profile.name}
        </div>
        <div className="text-sm" style={{ color: "#D4AF37" }}>
          {profile.global_title}
        </div>
        <div
          className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 rounded-full text-xs font-bold"
          style={{
            background: "rgba(212,175,55,0.12)",
            border: "1px solid rgba(212,175,55,0.3)",
            color: "#D4AF37",
          }}
        >
          Global Level {profile.global_level}
        </div>
      </motion.div>

      {/* All skills detailed */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
          Skill Sheet
        </div>
        <div className="space-y-3">
          {profile.active_skills.map((skill, i) => {
            const meta = SKILL_META[skill as SkillName];
            const data = profile.skills[skill as SkillName] ?? { level: 1, total_xp: 0, xp_into_level: 0, xp_needed: 100, title: "Just Started" };
            return (
              <motion.div
                key={skill}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.06 }}
                className="rounded-xl p-4"
                style={{
                  background: "rgba(18,21,28,0.8)",
                  border: `1px solid ${meta.color}18`,
                }}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span>{meta.icon}</span>
                    <div>
                      <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
                        {meta.label}
                      </div>
                      <div className="text-xs" style={{ color: "#8A8FA8" }}>
                        {data.title}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold tabular-nums" style={{ color: meta.color }}>
                      {data.level}
                    </div>
                    <div className="text-xs" style={{ color: "#8A8FA8" }}>
                      {data.total_xp.toLocaleString()} total XP
                    </div>
                  </div>
                </div>
                <XpBar
                  current={data.xp_into_level}
                  max={data.xp_needed}
                  color={meta.color}
                  height={5}
                />
              </motion.div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
