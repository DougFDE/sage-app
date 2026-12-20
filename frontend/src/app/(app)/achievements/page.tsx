"use client";

import { motion } from "framer-motion";

const ACHIEVEMENTS = [
  { id: "first_log",    title: "First Words",          desc: "Logged your first activity",              icon: "📝", skill: null,      earned: true,  flavor: "You talked to me. I'm touched." },
  { id: "gym_first",   title: "Iron Curious",          desc: "Logged your first workout",               icon: "🏋️", skill: "fitness", earned: true,  flavor: "The bar has been touched. Progress." },
  { id: "code_10h",    title: "10x (Hours, Not Dev)",  desc: "Logged 10 hours of coding",               icon: "💻", skill: "code",    earned: true,  flavor: "10 hours in. The compiler is warming up to you." },
  { id: "sleep_early", title: "Before Midnight",       desc: "Slept before midnight",                   icon: "🌙", skill: "sleep",   earned: false, flavor: "" },
  { id: "read_book",   title: "Actually Read the Book",desc: "Finished a book",                         icon: "📚", skill: "reading", earned: false, flavor: "" },
  { id: "boss_first",  title: "Boss Room Entered",     desc: "Set your first big goal",                 icon: "⚔️", skill: null,      earned: true,  flavor: "You walked into the boss room. Brave. Possibly unwise." },
  { id: "secret_1",    title: "???",                   desc: "Keep logging to find out",                icon: "❓", skill: null,      earned: false, flavor: "" },
  { id: "secret_2",    title: "???",                   desc: "Keep logging to find out",                icon: "❓", skill: null,      earned: false, flavor: "" },
];

export default function AchievementsPage() {
  const earned = ACHIEVEMENTS.filter((a) => a.earned);
  const locked = ACHIEVEMENTS.filter((a) => !a.earned);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: "#F0F0F0" }}>Achievements</h1>
        <p className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
          {earned.length} / {ACHIEVEMENTS.length} unlocked
        </p>
      </div>

      {/* Earned */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: "#D4AF37" }}>
          Unlocked
        </div>
        <div className="space-y-2">
          {earned.map((a, i) => (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.06 }}
              className="flex items-center gap-3 rounded-xl p-3"
              style={{
                background: "rgba(18,21,28,0.8)",
                border: "1px solid rgba(212,175,55,0.2)",
              }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
                style={{ background: "rgba(212,175,55,0.1)", border: "1px solid rgba(212,175,55,0.25)" }}
              >
                {a.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>{a.title}</div>
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>{a.flavor || a.desc}</div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Locked */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
          Locked
        </div>
        <div className="space-y-2">
          {locked.map((a, i) => (
            <motion.div
              key={a.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.06 + 0.2 }}
              className="flex items-center gap-3 rounded-xl p-3"
              style={{
                background: "rgba(18,21,28,0.4)",
                border: "1px solid rgba(255,255,255,0.04)",
                opacity: 0.5,
              }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
                style={{ background: "rgba(255,255,255,0.04)", filter: "grayscale(1)" }}
              >
                {a.icon}
              </div>
              <div>
                <div className="text-sm font-semibold" style={{ color: "#8A8FA8" }}>{a.title}</div>
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA866" }}>{a.desc}</div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  );
}
