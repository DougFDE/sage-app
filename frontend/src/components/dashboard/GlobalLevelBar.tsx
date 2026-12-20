"use client";

import { motion } from "framer-motion";

interface GlobalLevelBarProps {
  level: number;
  title: string;
  name: string;
}

export function GlobalLevelBar({ level, title, name }: GlobalLevelBarProps) {
  // Global level progress: position within current 10-level tier
  const tierProgress = ((level % 10) / 10) * 100;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="w-full rounded-2xl p-5"
      style={{
        background:
          "linear-gradient(135deg, rgba(18,21,28,0.95) 0%, rgba(26,22,10,0.95) 100%)",
        border: "1px solid rgba(212,175,55,0.25)",
        boxShadow: "0 0 40px rgba(212,175,55,0.08)",
      }}
    >
      <div className="flex items-center justify-between mb-4">
        {/* Left: name + title */}
        <div>
          <div className="text-xs tracking-widest uppercase mb-1" style={{ color: "#8A8FA8" }}>
            Player
          </div>
          <div className="text-xl font-bold" style={{ color: "#F0F0F0" }}>
            {name}
          </div>
          <div className="text-sm mt-0.5" style={{ color: "#D4AF37" }}>
            {title}
          </div>
        </div>

        {/* Right: level badge */}
        <div className="flex flex-col items-center">
          <div
            className="w-16 h-16 rounded-full flex flex-col items-center justify-center"
            style={{
              background: "rgba(212,175,55,0.1)",
              border: "2px solid rgba(212,175,55,0.4)",
              boxShadow: "0 0 20px rgba(212,175,55,0.2)",
            }}
          >
            <span className="text-xs tracking-wider" style={{ color: "#D4AF37" }}>
              LVL
            </span>
            <span
              className="text-2xl font-bold tabular-nums leading-none"
              style={{ color: "#D4AF37" }}
            >
              {level}
            </span>
          </div>
        </div>
      </div>

      {/* Global XP bar */}
      <div>
        <div className="flex justify-between mb-2">
          <span className="text-xs tracking-widest uppercase" style={{ color: "#8A8FA8" }}>
            Global Progress
          </span>
          <span className="text-xs tabular-nums" style={{ color: "#D4AF37" }}>
            Tier {Math.floor(level / 10) + 1}
          </span>
        </div>
        <div
          className="w-full rounded-full overflow-hidden"
          style={{
            height: 8,
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(212,175,55,0.1)",
          }}
        >
          <motion.div
            className="h-full rounded-full relative"
            style={{
              background:
                "linear-gradient(90deg, #B8860B, #D4AF37, #FFD700)",
              boxShadow: "0 0 10px rgba(212,175,55,0.5)",
            }}
            initial={{ width: 0 }}
            animate={{ width: `${tierProgress}%` }}
            transition={{ duration: 1.4, ease: [0.25, 0.46, 0.45, 0.94], delay: 0.2 }}
          >
            <motion.div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)",
                backgroundSize: "200% 100%",
              }}
              animate={{ backgroundPosition: ["200% 0", "-200% 0"] }}
              transition={{ duration: 2.5, repeat: Infinity, ease: "linear" }}
            />
          </motion.div>
        </div>
        <div className="flex justify-between mt-1">
          <span className="text-xs tabular-nums" style={{ color: "#D4AF3788" }}>
            {level % 10}/10 toward Lvl {Math.floor(level / 10) * 10 + 10}
          </span>
          <span className="text-xs" style={{ color: "#8A8FA8" }}>
            Global Max: 100
          </span>
        </div>
      </div>
    </motion.div>
  );
}
