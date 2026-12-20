"use client";

import { motion } from "framer-motion";

const DAILY_MESSAGES = [
  "Systems online. What are we doing today?",
  "You showed up. That's already better than yesterday.",
  "The quests aren't going to complete themselves. (I checked.)",
  "No pressure. But your skills aren't leveling up on their own.",
  "Ready when you are. No rush. (There's a little rush.)",
];

function getDailyMessage() {
  const dayIndex = new Date().getDay();
  return DAILY_MESSAGES[dayIndex % DAILY_MESSAGES.length];
}

export function SageMessage() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5, duration: 0.4 }}
      className="flex items-start gap-3 rounded-xl px-4 py-3"
      style={{
        background: "rgba(212,175,55,0.05)",
        border: "1px solid rgba(212,175,55,0.15)",
      }}
    >
      {/* SAGE avatar hexagon */}
      <div
        className="shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-xs font-bold"
        style={{
          background: "rgba(212,175,55,0.15)",
          border: "1px solid rgba(212,175,55,0.4)",
          color: "#D4AF37",
        }}
      >
        S
      </div>
      <div>
        <div className="text-xs font-semibold mb-0.5" style={{ color: "#D4AF37" }}>
          SAGE
        </div>
        <div className="text-sm" style={{ color: "#C0C4D0" }}>
          {getDailyMessage()}
        </div>
      </div>
    </motion.div>
  );
}
