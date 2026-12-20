"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";

interface XpBarProps {
  current: number;
  max: number;
  color: string;
  showNumbers?: boolean;
  height?: number;
}

export function XpBar({
  current,
  max,
  color,
  showNumbers = true,
  height = 6,
}: XpBarProps) {
  const pct = Math.min(100, max === 0 ? 0 : (current / max) * 100);
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    if (inView) setAnimated(true);
  }, [inView]);

  return (
    <div ref={ref} className="w-full">
      <div
        className="w-full rounded-full overflow-hidden"
        style={{
          height,
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.04)",
        }}
      >
        <motion.div
          className="h-full rounded-full relative"
          style={{
            background: `linear-gradient(90deg, ${color}99, ${color})`,
            boxShadow: `0 0 8px ${color}66`,
          }}
          initial={{ width: 0 }}
          animate={{ width: animated ? `${pct}%` : 0 }}
          transition={{ duration: 1.2, ease: [0.25, 0.46, 0.45, 0.94] }}
        >
          {/* Shimmer */}
          <motion.div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.25) 50%, transparent 100%)",
              backgroundSize: "200% 100%",
            }}
            animate={{ backgroundPosition: ["200% 0", "-200% 0"] }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          />
        </motion.div>
      </div>

      {showNumbers && (
        <div className="flex justify-between mt-1">
          <span style={{ color: color, fontSize: 11, fontVariantNumeric: "tabular-nums" }}>
            {current.toLocaleString()} XP
          </span>
          <span style={{ color: "#8A8FA8", fontSize: 11 }}>
            {max.toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );
}
