"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { XpBar } from "@/components/ui/XpBar";
import { mockFriends, mockFeedEvents } from "@/lib/mock";
import { SkillName, SKILL_META } from "@/types";

const SOCIAL_COLOR = "#22C55E";
const CARD_BG = "rgba(18,21,28,0.8)";

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return `hsl(${Math.abs(hash) % 360}, 55%, 40%)`;
}

function initials(name: string): string {
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)   return "just now";
  if (mins  < 60)  return `${mins}m ago`;
  if (hours < 24)  return `${hours}h ago`;
  if (days  === 1) return "yesterday";
  return `${days}d ago`;
}

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-full font-bold shrink-0"
      style={{
        width: size,
        height: size,
        background: avatarColor(name),
        fontSize: size * 0.38,
        color: "#fff",
      }}
    >
      {initials(name)}
    </div>
  );
}

export default function FriendProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const router = useRouter();

  const friend = mockFriends.find((f) => f.username === username);

  if (!friend) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <div className="text-3xl">👤</div>
        <div className="text-sm" style={{ color: "#8A8FA8" }}>User not found</div>
        <button
          onClick={() => router.back()}
          className="text-xs px-3 py-1.5 rounded-xl"
          style={{ background: "rgba(255,255,255,0.06)", color: "#8A8FA8" }}
        >
          ← Go back
        </button>
      </div>
    );
  }

  const friendEvents = mockFeedEvents.filter((e) => e.user_id === friend.id);

  return (
    <div className="space-y-5">
      {/* Back button */}
      <button
        onClick={() => router.back()}
        className="flex items-center gap-1.5 text-sm"
        style={{ color: "#8A8FA8" }}
      >
        ← Back
      </button>

      {/* Profile card */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl p-5 text-center"
        style={{
          background: "linear-gradient(135deg, rgba(18,21,28,0.95), rgba(10,18,12,0.95))",
          border: `1px solid ${SOCIAL_COLOR}25`,
        }}
      >
        <Avatar name={friend.display_name} size={64} />
        <div className="mt-3 text-xl font-bold" style={{ color: "#F0F0F0" }}>
          {friend.display_name}
        </div>
        <div className="text-sm mt-0.5" style={{ color: "#8A8FA8" }}>
          @{friend.username}
        </div>
        <div
          className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 rounded-full text-xs font-bold"
          style={{
            background: "rgba(212,175,55,0.12)",
            border: "1px solid rgba(212,175,55,0.3)",
            color: "#D4AF37",
          }}
        >
          Global Level {friend.global_level} · {friend.global_title}
        </div>

        {/* Follow status */}
        <div className="mt-4">
          {friend.is_mutual ? (
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl"
              style={{
                background: `${SOCIAL_COLOR}12`,
                border: `1px solid ${SOCIAL_COLOR}30`,
                color: SOCIAL_COLOR,
              }}
            >
              ✓ Mutual friends
            </span>
          ) : friend.follow_status === "pending" ? (
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "#8A8FA8",
              }}
            >
              Pending…
            </span>
          ) : (
            <button
              className="text-xs font-semibold px-4 py-1.5 rounded-xl"
              style={{ background: SOCIAL_COLOR, color: "#000" }}
            >
              + Follow
            </button>
          )}
        </div>
      </motion.div>

      {/* Skill sheet */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
          Skill Sheet
        </div>
        <div className="space-y-2">
          {friend.public_skills.map((skill, i) => {
            const meta = SKILL_META[skill as SkillName];
            const data = friend.skills[skill as SkillName];
            if (!data) return null;
            return (
              <motion.div
                key={skill}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="rounded-xl p-4"
                style={{ background: CARD_BG, border: `1px solid ${meta.color}18` }}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span>{meta.icon}</span>
                    <div>
                      <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
                        {meta.label}
                      </div>
                      <div className="text-xs" style={{ color: "#8A8FA8" }}>{data.title}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold tabular-nums" style={{ color: meta.color }}>
                      {data.level}
                    </div>
                    <div className="text-xs" style={{ color: "#8A8FA8" }}>
                      {data.total_xp.toLocaleString()} XP
                    </div>
                  </div>
                </div>
                <XpBar current={data.xp_into_level} max={data.xp_needed} color={meta.color} height={4} />
              </motion.div>
            );
          })}

          {/* Locked skills hint */}
          {(Object.keys(mockFriends[0].skills).length - friend.public_skills.length > 0) ||
            friend.public_skills.length < 9 ? (
            <div
              className="rounded-xl px-4 py-3 text-xs text-center"
              style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px dashed rgba(255,255,255,0.07)",
                color: "#8A8FA850",
              }}
            >
              🔒 Some skills are private
            </div>
          ) : null}
        </div>
      </section>

      {/* Recent activity */}
      {friendEvents.length > 0 && (
        <section>
          <div className="text-xs font-bold tracking-widest uppercase mb-3" style={{ color: "#8A8FA8" }}>
            Recent Activity
          </div>
          <div className="space-y-2">
            {friendEvents.map((evt) => {
              const meta = evt.skill ? SKILL_META[evt.skill] : null;
              let label = "";
              if (evt.event_type === "level_up")          label = `🎉 Hit Level ${evt.payload.new_level} in ${meta?.label}`;
              if (evt.event_type === "quest_complete")    label = `✅ Completed "${evt.payload.quest_title}"`;
              if (evt.event_type === "boss_defeat")       label = `⚔️ Defeated ${evt.payload.boss_name}`;
              if (evt.event_type === "streak_milestone")  label = `🔥 ${evt.payload.streak_days}-day streak in ${meta?.label}`;
              if (evt.event_type === "social_log")        label = `🌿 Touched grass`;

              const totalReactions = evt.reactions.reduce((s, r) => s + r.user_ids.length, 0);

              return (
                <div
                  key={evt.id}
                  className="rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                  style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.05)" }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate" style={{ color: "#D0D4E0" }}>{label}</div>
                    <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>{timeAgo(evt.created_at)}</div>
                  </div>
                  {totalReactions > 0 && (
                    <div className="shrink-0 text-xs" style={{ color: "#8A8FA8" }}>
                      {evt.reactions.slice(0, 3).map((r) => r.reaction).join("")} {totalReactions}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
