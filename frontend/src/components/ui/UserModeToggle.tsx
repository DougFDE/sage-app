"use client";

import { useState, useEffect } from "react";
import { getActiveMode, setActiveUser, type UserMode } from "@/lib/api";

export function UserModeToggle() {
  const [mode, setMode] = useState<UserMode>("test");

  useEffect(() => {
    setMode(getActiveMode());
  }, []);

  function toggle() {
    const next: UserMode = mode === "test" ? "real" : "test";
    setActiveUser(next);
  }

  const isReal = mode === "real";

  return (
    <button
      onClick={toggle}
      title={`Switch to ${isReal ? "test" : "real"} mode`}
      className="fixed bottom-24 right-4 z-50 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shadow-lg transition-all"
      style={{
        background: isReal ? "rgba(34,197,94,0.15)" : "rgba(139,92,246,0.15)",
        border: `1px solid ${isReal ? "rgba(34,197,94,0.4)" : "rgba(139,92,246,0.4)"}`,
        color: isReal ? "#22C55E" : "#A78BFA",
        backdropFilter: "blur(8px)",
      }}
    >
      <span>{isReal ? "●" : "○"}</span>
      {isReal ? "REAL" : "TEST"}
    </button>
  );
}
