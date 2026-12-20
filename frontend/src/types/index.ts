export type SkillName =
  | "fitness"
  | "code"
  | "career"
  | "social"
  | "finance"
  | "sleep"
  | "reading"
  | "nutrition"
  | "mindfulness";

export interface SkillData {
  level: number;
  total_xp: number;
  xp_into_level: number;
  xp_needed: number;
  title: string;
}

export interface UserProfile {
  id: string;
  name: string;
  onboarding_complete: boolean;
  active_skills: SkillName[];
  global_level: number;
  global_title: string;
  skills: Record<SkillName, SkillData>;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  skill: SkillName;
  quest_type: "weekly" | "side" | "boss";
  xp_reward: number;
  progress: number;
  target: string;
  boss_name?: string;
  max_hp?: number;
  current_hp?: number;
}

// ── Social types ──────────────────────────────────────────────────────────────

export type ReactionType = "🔥" | "❤️" | "💪" | "🧠" | "✨";

export type FeedEventType =
  | "level_up"
  | "quest_complete"
  | "boss_defeat"
  | "streak_milestone"
  | "social_log";

export interface FeedComment {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  text: string;
  created_at: string;
}

export interface FeedReaction {
  reaction: ReactionType;
  user_ids: string[];
}

export interface FeedEvent {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  event_type: FeedEventType;
  skill?: SkillName;
  payload: {
    new_level?: number;
    old_title?: string;
    new_title?: string;
    total_xp?: number;
    quest_title?: string;
    xp_earned?: number;
    quest_type?: "weekly" | "boss" | "side";
    boss_name?: string;
    streak_days?: number;
    log_note?: string;
  };
  reactions: FeedReaction[];
  comments: FeedComment[];
  created_at: string;
}

export interface SocialFriend {
  id: string;
  username: string;
  display_name: string;
  global_level: number;
  global_title: string;
  skills: Partial<Record<SkillName, SkillData>>;
  public_skills: SkillName[];
  follow_status: "following" | "pending" | "none";
  is_mutual: boolean;
}

export interface SocialNotification {
  id: string;
  type: "reaction" | "comment" | "follow_accept" | "follow_request";
  from_display_name: string;
  from_username: string;
  feed_event_id?: string;
  skill?: SkillName;
  reaction?: ReactionType;
  comment_text?: string;
  created_at: string;
  read: boolean;
}

// ── Skill meta ─────────────────────────────────────────────────────────────────

export const SKILL_META: Record<
  SkillName,
  { label: string; color: string; icon: string }
> = {
  fitness:   { label: "Fitness",   color: "#EF4444", icon: "🏋️" },
  code:      { label: "Code",      color: "#3B82F6", icon: "💻" },
  career:    { label: "Career",    color: "#F59E0B", icon: "💼" },
  social:    { label: "Social",    color: "#22C55E", icon: "🤝" },
  finance:   { label: "Finance",   color: "#14B8A6", icon: "💰" },
  sleep:     { label: "Sleep",     color: "#A855F7", icon: "🌙" },
  reading:   { label: "Reading",   color: "#EAB308", icon: "📚" },
  nutrition:    { label: "Nutrition",    color: "#84CC16", icon: "🥗" },
  mindfulness:  { label: "Mindfulness",  color: "#6366F1", icon: "🧘" },
};
