"use client";

import { GlobalLevelBar } from "@/components/dashboard/GlobalLevelBar";
import { SkillCard } from "@/components/dashboard/SkillCard";
import { SageMessage } from "@/components/dashboard/SageMessage";
import { QuestCard } from "@/components/quests/QuestCard";
import { useProfile, useQuests } from "@/lib/hooks";
import { SkillName } from "@/types";
import { motion } from "framer-motion";

export default function DashboardPage() {
  const { data: profile, loading: profileLoading } = useProfile();
  const { data: quests, loading: questsLoading } = useQuests();
  const activeSkills = profile.active_skills;
  const activeQuests = quests.slice(0, 3);

  if (profileLoading) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-sm" style={{ color: "#8A8FA8" }}>Loading...</div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Global level */}
      <GlobalLevelBar
        level={profile.global_level}
        title={profile.global_title}
        name={profile.name}
      />

      {/* SAGE daily message */}
      <SageMessage />

      {/* Skill grid */}
      <section>
        <div
          className="text-xs font-semibold tracking-widest uppercase mb-3"
          style={{ color: "#8A8FA8" }}
        >
          Skills
        </div>
        <div className="grid grid-cols-2 gap-3">
          {activeSkills.map((skill, i) => (
            <SkillCard
              key={skill}
              skill={skill as SkillName}
              data={profile.skills[skill as SkillName] ?? { level: 1, total_xp: 0, xp_into_level: 0, xp_needed: 100, title: "Just Started" }}
              index={i}
            />
          ))}
        </div>
      </section>

      {/* Active quests preview */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div
            className="text-xs font-semibold tracking-widest uppercase"
            style={{ color: "#8A8FA8" }}
          >
            Active Quests
          </div>
          <motion.a
            href="/quests"
            whileTap={{ scale: 0.96 }}
            className="text-xs"
            style={{ color: "#D4AF37" }}
          >
            View all →
          </motion.a>
        </div>
        <div className="space-y-3">
          {activeQuests.map((q, i) => (
            <QuestCard key={q.id} quest={q} index={i} />
          ))}
        </div>
      </section>
    </div>
  );
}
