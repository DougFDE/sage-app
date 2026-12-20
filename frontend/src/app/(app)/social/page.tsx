"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { XpBar } from "@/components/ui/XpBar";
import { useProfile } from "@/lib/hooks";
import { mockFeedEvents, mockFriends, mockSocialNotifications } from "@/lib/mock";
import {
  SkillName,
  SKILL_META,
  FeedEvent,
  FeedComment,
  ReactionType,
  SocialFriend,
  SocialNotification,
} from "@/types";

// ── Constants ──────────────────────────────────────────────────────────────────

const SOCIAL_COLOR = "#22C55E";
const CARD_BG = "rgba(18,21,28,0.8)";
const MY_USER_ID = "douglas";
const REACTIONS: ReactionType[] = ["🔥", "❤️", "💪", "🧠", "✨"];

const SOCIAL_QUESTS = [
  { id: "sq1", title: "Touch Grass",      description: "Log a real-world hangout this week", progress: 0, target: 1, xp: 80  },
  { id: "sq2", title: "Community Pulse",  description: "React or comment on 5 friend posts",  progress: 2, target: 5, xp: 60  },
  { id: "sq3", title: "Hype Machine",     description: "Comment on a friend's level-up",       progress: 0, target: 1, xp: 40  },
];

// ── Helpers ────────────────────────────────────────────────────────────────────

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

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return `hsl(${Math.abs(hash) % 360}, 55%, 40%)`;
}

function initials(name: string): string {
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

// ── Sub-components ─────────────────────────────────────────────────────────────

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

function SkillPill({ skill }: { skill: SkillName }) {
  const meta = SKILL_META[skill];
  return (
    <span
      className="text-xs font-semibold px-1.5 py-0.5 rounded-md"
      style={{ background: `${meta.color}18`, color: meta.color }}
    >
      {meta.icon} {meta.label}
    </span>
  );
}

// ── Reaction bar ───────────────────────────────────────────────────────────────

function ReactionBar({
  reactions,
  onReact,
  onToggleComments,
  commentCount,
}: {
  reactions: FeedEvent["reactions"];
  onReact: (r: ReactionType) => void;
  onToggleComments: () => void;
  commentCount: number;
}) {
  const myReactions = new Set(
    reactions.filter((r) => r.user_ids.includes(MY_USER_ID)).map((r) => r.reaction)
  );

  return (
    <div className="flex items-center gap-1 flex-wrap mt-3">
      {REACTIONS.map((r) => {
        const bucket = reactions.find((b) => b.reaction === r);
        const count  = bucket?.user_ids.length ?? 0;
        const mine   = myReactions.has(r);
        return (
          <button
            key={r}
            onClick={() => onReact(r)}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-all"
            style={{
              background: mine ? `${SOCIAL_COLOR}20` : "rgba(255,255,255,0.05)",
              border: `1px solid ${mine ? SOCIAL_COLOR + "50" : "rgba(255,255,255,0.08)"}`,
              color: mine ? SOCIAL_COLOR : count > 0 ? "#D0D4E0" : "#8A8FA8",
            }}
          >
            <span>{r}</span>
            {count > 0 && <span className="tabular-nums">{count}</span>}
          </button>
        );
      })}
      <button
        onClick={onToggleComments}
        className="ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-all"
        style={{
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.07)",
          color: commentCount > 0 ? "#D0D4E0" : "#8A8FA8",
        }}
      >
        <span>↩</span>
        {commentCount > 0 && <span>{commentCount}</span>}
      </button>
    </div>
  );
}

// ── Comment thread ─────────────────────────────────────────────────────────────

function CommentThread({
  comments,
  onPost,
}: {
  comments: FeedComment[];
  onPost: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");

  function submit() {
    const t = draft.trim();
    if (!t) return;
    onPost(t);
    setDraft("");
  }

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2 }}
      className="overflow-hidden"
    >
      <div
        className="mt-3 pt-3 space-y-2"
        style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
      >
        {comments.map((c) => (
          <div key={c.id} className="flex gap-2">
            <Avatar name={c.display_name} size={26} />
            <div
              className="flex-1 rounded-xl px-3 py-2"
              style={{ background: "rgba(255,255,255,0.04)" }}
            >
              <span className="text-xs font-semibold mr-1.5" style={{ color: "#D0D4E0" }}>
                {c.display_name}
              </span>
              <span className="text-xs" style={{ color: "#A0A4B8" }}>{c.text}</span>
            </div>
          </div>
        ))}

        {/* Input */}
        <div className="flex gap-2 pt-1">
          <Avatar name="Douglas" size={26} />
          <div
            className="flex flex-1 items-center gap-2 rounded-xl px-3"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.09)",
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Add a comment…"
              className="flex-1 bg-transparent py-2 text-xs outline-none"
              style={{ color: "#F0F0F0" }}
            />
            {draft.trim() && (
              <button
                onClick={submit}
                className="text-xs font-semibold"
                style={{ color: SOCIAL_COLOR }}
              >
                Post
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ── Feed item ──────────────────────────────────────────────────────────────────

function FeedItem({
  event,
  onReact,
  onComment,
}: {
  event: FeedEvent;
  onReact: (id: string, r: ReactionType) => void;
  onComment: (id: string, text: string) => void;
}) {
  const [showComments, setShowComments] = useState(false);

  function renderBody() {
    const { event_type, payload } = event;

    if (event_type === "level_up") {
      return (
        <div>
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            🎉 Hit Level {payload.new_level}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            "{payload.old_title}" → "{payload.new_title}"
          </div>
          {payload.total_xp && (
            <div className="text-xs mt-0.5 tabular-nums" style={{ color: "#8A8FA860" }}>
              {payload.total_xp.toLocaleString()} total XP
            </div>
          )}
        </div>
      );
    }

    if (event_type === "quest_complete") {
      return (
        <div>
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            ✅ Completed "{payload.quest_title}"
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            {payload.quest_type === "weekly" ? "Weekly quest" : payload.quest_type === "boss" ? "Boss quest" : "Side quest"}
            {payload.xp_earned && (
              <span style={{ color: "#D4AF37", marginLeft: 6 }}>+{payload.xp_earned} XP</span>
            )}
          </div>
        </div>
      );
    }

    if (event_type === "boss_defeat") {
      return (
        <div>
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            ⚔️ Defeated {payload.boss_name}!
          </div>
          {payload.xp_earned && (
            <div className="text-xs mt-0.5" style={{ color: "#D4AF37" }}>
              +{payload.xp_earned} XP
            </div>
          )}
        </div>
      );
    }

    if (event_type === "streak_milestone") {
      return (
        <div>
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            🔥 {payload.streak_days}-day streak!
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            Consistency unlocked
          </div>
        </div>
      );
    }

    if (event_type === "social_log") {
      return (
        <div>
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            🌿 Touched grass
          </div>
          {payload.log_note && (
            <div className="text-xs mt-0.5 italic" style={{ color: "#8A8FA8" }}>
              "{payload.log_note}"
            </div>
          )}
        </div>
      );
    }

    return null;
  }

  return (
    <div
      className="rounded-2xl p-4"
      style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.06)" }}
    >
      {/* Header row */}
      <div className="flex items-start gap-3">
        <Avatar name={event.display_name} size={36} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
              {event.display_name}
            </span>
            {event.skill && <SkillPill skill={event.skill} />}
            <span className="text-xs ml-auto shrink-0" style={{ color: "#8A8FA8" }}>
              {timeAgo(event.created_at)}
            </span>
          </div>
          <div className="mt-2">{renderBody()}</div>
        </div>
      </div>

      {/* Reactions + comment toggle */}
      <ReactionBar
        reactions={event.reactions}
        onReact={(r) => onReact(event.id, r)}
        onToggleComments={() => setShowComments((v) => !v)}
        commentCount={event.comments.length}
      />

      {/* Comments */}
      <AnimatePresence>
        {showComments && (
          <CommentThread
            comments={event.comments}
            onPost={(text) => onComment(event.id, text)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Skill filter ───────────────────────────────────────────────────────────────

const FEED_SKILLS: SkillName[] = ["fitness", "code", "career", "sleep", "reading", "nutrition", "mindfulness", "social"];

function SkillFilter({
  active,
  onChange,
}: {
  active: SkillName | "all";
  onChange: (v: SkillName | "all") => void;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
      {(["all", ...FEED_SKILLS] as const).map((s) => {
        const isAll = s === "all";
        const meta  = isAll ? null : SKILL_META[s];
        const isActive = active === s;
        return (
          <button
            key={s}
            onClick={() => onChange(s)}
            className="shrink-0 text-xs font-semibold rounded-xl px-3 py-1.5 transition-all"
            style={{
              background: isActive
                ? isAll ? "rgba(212,175,55,0.15)" : `${meta!.color}18`
                : "rgba(255,255,255,0.04)",
              border: `1px solid ${isActive ? (isAll ? "rgba(212,175,55,0.4)" : meta!.color + "44") : "rgba(255,255,255,0.07)"}`,
              color: isActive ? (isAll ? "#D4AF37" : meta!.color) : "#8A8FA8",
            }}
          >
            {isAll ? "All" : `${meta!.icon} ${meta!.label}`}
          </button>
        );
      })}
    </div>
  );
}

// ── Friends tab ────────────────────────────────────────────────────────────────

function FriendCard({ friend, onClick }: { friend: SocialFriend; onClick: () => void }) {
  const topSkill = friend.public_skills[0];
  const topMeta  = topSkill ? SKILL_META[topSkill] : null;

  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 rounded-2xl p-4 text-left transition-all active:scale-98"
      style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.06)" }}
    >
      <Avatar name={friend.display_name} size={44} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
            {friend.display_name}
          </span>
          <span className="text-xs" style={{ color: "#8A8FA8" }}>@{friend.username}</span>
        </div>
        <div className="text-xs mt-0.5" style={{ color: "#D4AF37" }}>
          Lv {friend.global_level} · {friend.global_title}
        </div>
        {topSkill && topMeta && (
          <div className="mt-1.5">
            <SkillPill skill={topSkill} />
          </div>
        )}
      </div>
      <span style={{ color: "#8A8FA8" }}>›</span>
    </button>
  );
}

function FriendsContent({ friends }: { friends: SocialFriend[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");

  const filtered = friends.filter(
    (f) =>
      f.display_name.toLowerCase().includes(search.toLowerCase()) ||
      f.username.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-3">
      {/* Search */}
      <div
        className="flex items-center gap-2 rounded-xl px-3 py-2"
        style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.07)" }}
      >
        <span style={{ color: "#8A8FA8" }}>🔍</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by username…"
          className="flex-1 bg-transparent text-sm outline-none"
          style={{ color: "#F0F0F0" }}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12" style={{ color: "#8A8FA8" }}>
          <div className="text-3xl mb-2">👥</div>
          <div className="text-sm">No friends found</div>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((f) => (
            <FriendCard
              key={f.id}
              friend={f}
              onClick={() => router.push(`/social/${f.username}`)}
            />
          ))}
        </div>
      )}

      {/* Add friends placeholder */}
      <button
        className="w-full rounded-2xl p-4 text-sm font-medium text-center"
        style={{
          border: `1px dashed ${SOCIAL_COLOR}40`,
          color: SOCIAL_COLOR,
          background: `${SOCIAL_COLOR}08`,
        }}
      >
        + Add a friend by username
      </button>
    </div>
  );
}

// ── My Skill tab ───────────────────────────────────────────────────────────────

function HangoutLogModal({ onClose, onLog }: { onClose: () => void; onLog: (note: string) => void }) {
  const [note, setNote] = useState("");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 80, opacity: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-lg rounded-t-2xl p-5 space-y-4"
        style={{ background: "#12151C", border: "1px solid rgba(255,255,255,0.08)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-base font-bold" style={{ color: "#F0F0F0" }}>
          🌿 Log a Hangout
        </div>
        <div
          className="rounded-xl px-3 py-2"
          style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
        >
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Who'd you see? What happened? (optional)"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: "#F0F0F0" }}
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl py-3 text-sm font-semibold"
            style={{ background: "rgba(255,255,255,0.06)", color: "#8A8FA8" }}
          >
            Cancel
          </button>
          <button
            onClick={() => { onLog(note); onClose(); }}
            className="flex-1 rounded-xl py-3 text-sm font-semibold"
            style={{ background: SOCIAL_COLOR, color: "#000" }}
          >
            Log +30 XP
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function MySkillContent({ unreadCount, onMarkRead }: { unreadCount: number; onMarkRead: () => void }) {
  const { data: profile } = useProfile();
  const [showLogModal, setShowLogModal] = useState(false);
  const [logged, setLogged] = useState(false);

  const socialSkill = profile.skills.social ?? { level: 1, total_xp: 0, xp_into_level: 0, xp_needed: 100, title: "Lurker Mode" };

  function handleLog(note: string) {
    setLogged(true);
    // In production: call API to log hangout and award XP
  }

  return (
    <div className="space-y-4">
      {/* Skill header */}
      <div
        className="rounded-2xl p-5"
        style={{
          background: "linear-gradient(135deg, rgba(18,21,28,0.95), rgba(10,28,15,0.95))",
          border: `1px solid ${SOCIAL_COLOR}25`,
        }}
      >
        <div className="flex items-center gap-3 mb-4">
          <div
            className="w-12 h-12 flex items-center justify-center rounded-2xl text-2xl"
            style={{ background: `${SOCIAL_COLOR}18`, border: `1px solid ${SOCIAL_COLOR}40` }}
          >
            🤝
          </div>
          <div>
            <div className="font-bold text-lg" style={{ color: SOCIAL_COLOR }}>Social</div>
            <div className="text-sm" style={{ color: "#8A8FA8" }}>{socialSkill.title}</div>
          </div>
          <div className="ml-auto text-right">
            <div className="text-3xl font-bold tabular-nums" style={{ color: SOCIAL_COLOR }}>
              {socialSkill.level}
            </div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {socialSkill.total_xp.toLocaleString()} XP
            </div>
          </div>
        </div>
        <XpBar current={socialSkill.xp_into_level} max={socialSkill.xp_needed} color={SOCIAL_COLOR} height={6} />
        <div className="flex justify-between text-xs mt-1" style={{ color: "#8A8FA8" }}>
          <span>{socialSkill.xp_into_level} XP</span>
          <span>{socialSkill.xp_needed} to Lv {socialSkill.level + 1}</span>
        </div>
      </div>

      {/* Quests */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-2" style={{ color: "#8A8FA8" }}>
          Active Quests
        </div>
        <div className="space-y-2">
          {SOCIAL_QUESTS.map((q) => {
            const pct = Math.min(q.progress / q.target, 1);
            return (
              <div
                key={q.id}
                className="rounded-xl p-4"
                style={{ background: CARD_BG, border: `1px solid ${SOCIAL_COLOR}15` }}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>{q.title}</div>
                    <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>{q.description}</div>
                  </div>
                  <div
                    className="shrink-0 text-xs font-bold px-2 py-0.5 rounded-lg"
                    style={{ background: "rgba(212,175,55,0.12)", color: "#D4AF37" }}
                  >
                    +{q.xp} XP
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)", height: 4 }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct * 100}%`, background: SOCIAL_COLOR }}
                    />
                  </div>
                  <span className="text-xs tabular-nums shrink-0" style={{ color: "#8A8FA8" }}>
                    {q.progress}/{q.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* XP sources info */}
      <section>
        <div className="text-xs font-bold tracking-widest uppercase mb-2" style={{ color: "#8A8FA8" }}>
          How You Earn XP
        </div>
        <div
          className="rounded-xl p-4 space-y-2"
          style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.06)" }}
        >
          {[
            { action: "Log a hangout",                xp: 30 },
            { action: "Comment on a post",            xp: 15 },
            { action: "React to a post",              xp: 10 },
            { action: "Friend accepts your follow",   xp: 25 },
          ].map(({ action, xp }) => (
            <div key={action} className="flex items-center justify-between">
              <span className="text-xs" style={{ color: "#A0A4B8" }}>{action}</span>
              <span className="text-xs font-bold tabular-nums" style={{ color: SOCIAL_COLOR }}>+{xp} XP</span>
            </div>
          ))}
        </div>
      </section>

      {/* Log hangout button */}
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={() => setShowLogModal(true)}
        disabled={logged}
        className="w-full rounded-2xl py-4 font-semibold text-sm"
        style={{
          background: logged ? "rgba(34,197,94,0.08)" : SOCIAL_COLOR,
          color: logged ? SOCIAL_COLOR : "#000",
          border: logged ? `1px solid ${SOCIAL_COLOR}40` : "none",
          opacity: logged ? 0.7 : 1,
        }}
      >
        {logged ? "✓ Hangout logged today" : "🌿 Log a Hangout  +30 XP"}
      </motion.button>

      <AnimatePresence>
        {showLogModal && (
          <HangoutLogModal onClose={() => setShowLogModal(false)} onLog={handleLog} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Notification panel ─────────────────────────────────────────────────────────

function NotificationPanel({
  notifications,
  onClose,
  onMarkAllRead,
}: {
  notifications: SocialNotification[];
  onClose: () => void;
  onMarkAllRead: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.18 }}
      className="absolute top-full right-0 mt-2 w-72 rounded-2xl overflow-hidden z-40"
      style={{
        background: "#12151C",
        border: "1px solid rgba(255,255,255,0.1)",
        boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
      }}
    >
      <div
        className="flex items-center justify-between px-4 py-3"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        <span className="text-sm font-bold" style={{ color: "#F0F0F0" }}>Notifications</span>
        {notifications.some((n) => !n.read) && (
          <button
            onClick={onMarkAllRead}
            className="text-xs"
            style={{ color: SOCIAL_COLOR }}
          >
            Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="py-8 text-center text-sm" style={{ color: "#8A8FA8" }}>
          You're all caught up
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
          {notifications.map((n) => (
            <div
              key={n.id}
              className="flex items-start gap-3 px-4 py-3"
              style={{ background: n.read ? "transparent" : `${SOCIAL_COLOR}08` }}
            >
              <Avatar name={n.from_display_name} size={30} />
              <div className="flex-1 min-w-0">
                <div className="text-xs" style={{ color: "#D0D4E0" }}>
                  <span className="font-semibold">{n.from_display_name}</span>{" "}
                  {n.type === "reaction" && <>reacted {n.reaction} to your post</>}
                  {n.type === "comment" && <>commented: "{n.comment_text}"</>}
                  {n.type === "follow_accept" && <>accepted your follow request</>}
                  {n.type === "follow_request" && <>wants to follow you</>}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA860" }}>
                  {timeAgo(n.created_at)}
                </div>
              </div>
              {!n.read && (
                <div
                  className="w-2 h-2 rounded-full shrink-0 mt-1"
                  style={{ background: SOCIAL_COLOR }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

type Tab = "feed" | "friends" | "skill";

export default function SocialPage() {
  const [tab, setTab]               = useState<Tab>("feed");
  const [skillFilter, setSkillFilter] = useState<SkillName | "all">("all");
  const [events, setEvents]         = useState<FeedEvent[]>(mockFeedEvents);
  const [friends]                   = useState(mockFriends);
  const [notifications, setNotifications] = useState<SocialNotification[]>(mockSocialNotifications);
  const [showNotifs, setShowNotifs] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filteredEvents =
    skillFilter === "all" ? events : events.filter((e) => e.skill === skillFilter);

  function handleReact(eventId: string, reaction: ReactionType) {
    setEvents((prev) =>
      prev.map((evt) => {
        if (evt.id !== eventId) return evt;
        const existing = evt.reactions.find((r) => r.reaction === reaction);
        const hasMyReaction = existing?.user_ids.includes(MY_USER_ID);

        let newReactions = evt.reactions.filter((r) => r.reaction !== reaction);
        if (existing) {
          const newIds = hasMyReaction
            ? existing.user_ids.filter((id) => id !== MY_USER_ID)
            : [...existing.user_ids, MY_USER_ID];
          if (newIds.length > 0) newReactions = [...newReactions, { reaction, user_ids: newIds }];
        } else {
          newReactions = [...newReactions, { reaction, user_ids: [MY_USER_ID] }];
        }
        return { ...evt, reactions: newReactions };
      })
    );
  }

  function handleComment(eventId: string, text: string) {
    setEvents((prev) =>
      prev.map((evt) => {
        if (evt.id !== eventId) return evt;
        const newComment: FeedComment = {
          id: `c-${Date.now()}`,
          user_id: MY_USER_ID,
          username: "douglas",
          display_name: "Douglas",
          text,
          created_at: new Date().toISOString(),
        };
        return { ...evt, comments: [...evt.comments, newComment] };
      })
    );
  }

  function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  const TAB_ITEMS: { id: Tab; label: string }[] = [
    { id: "feed",    label: "Feed" },
    { id: "friends", label: "Friends" },
    { id: "skill",   label: "My Skill" },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 flex items-center justify-center rounded-xl text-xl"
            style={{ background: `${SOCIAL_COLOR}18`, border: `1px solid ${SOCIAL_COLOR}40` }}
          >
            🤝
          </div>
          <div>
            <div className="font-bold" style={{ color: SOCIAL_COLOR }}>Social</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {friends.length} friend{friends.length !== 1 ? "s" : ""}
            </div>
          </div>
        </div>

        {/* Notification bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifs((v) => !v)}
            className="relative flex items-center justify-center w-9 h-9 rounded-xl"
            style={{
              background: showNotifs ? `${SOCIAL_COLOR}15` : "rgba(255,255,255,0.05)",
              border: `1px solid ${showNotifs ? SOCIAL_COLOR + "40" : "rgba(255,255,255,0.08)"}`,
            }}
          >
            <span style={{ fontSize: 16 }}>🔔</span>
            {unreadCount > 0 && (
              <span
                className="absolute -top-1 -right-1 flex items-center justify-center rounded-full text-white font-bold"
                style={{
                  background: SOCIAL_COLOR,
                  fontSize: 9,
                  minWidth: 14,
                  height: 14,
                  padding: "0 3px",
                }}
              >
                {unreadCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {showNotifs && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowNotifs(false)} />
                <NotificationPanel
                  notifications={notifications}
                  onClose={() => setShowNotifs(false)}
                  onMarkAllRead={handleMarkAllRead}
                />
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2">
        {TAB_ITEMS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="px-4 py-2 text-sm font-semibold rounded-xl transition-all"
            style={{
              background: tab === id ? `${SOCIAL_COLOR}18` : "transparent",
              border: `1px solid ${tab === id ? SOCIAL_COLOR + "44" : "rgba(255,255,255,0.06)"}`,
              color: tab === id ? SOCIAL_COLOR : "#8A8FA8",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <AnimatePresence mode="wait">
        {tab === "feed" && (
          <motion.div
            key="feed"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <SkillFilter active={skillFilter} onChange={setSkillFilter} />
            {filteredEvents.length === 0 ? (
              <div
                className="rounded-2xl p-10 text-center"
                style={{ background: CARD_BG, border: "1px solid rgba(255,255,255,0.06)" }}
              >
                <div className="text-3xl mb-2">📡</div>
                <div className="text-sm" style={{ color: "#8A8FA8" }}>No activity here yet</div>
              </div>
            ) : (
              filteredEvents.map((evt) => (
                <FeedItem key={evt.id} event={evt} onReact={handleReact} onComment={handleComment} />
              ))
            )}
          </motion.div>
        )}

        {tab === "friends" && (
          <motion.div
            key="friends"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
          >
            <FriendsContent friends={friends} />
          </motion.div>
        )}

        {tab === "skill" && (
          <motion.div
            key="skill"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
          >
            <MySkillContent unreadCount={unreadCount} onMarkRead={handleMarkAllRead} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
