import math

# XP formula: XP to go from level N to N+1 = floor(100 * 1.08^(N-1))
# This gives a gentle 8% increase per level — grindy but not punishing


def xp_for_next_level(current_level: int) -> int:
    """XP needed to advance from current_level to current_level + 1."""
    return math.floor(100 * (1.08 ** (current_level - 1)))


def total_xp_for_level(target_level: int) -> int:
    """Total cumulative XP needed to reach target_level from level 1."""
    if target_level <= 1:
        return 0
    return sum(xp_for_next_level(lvl) for lvl in range(1, target_level))


def level_from_xp(total_xp: int) -> tuple[int, int, int]:
    """
    Given total XP, return (current_level, xp_into_current_level, xp_needed_for_next).
    """
    level = 1
    accumulated = 0
    while True:
        needed = xp_for_next_level(level)
        if accumulated + needed > total_xp:
            return level, total_xp - accumulated, needed
        accumulated += needed
        level += 1


def global_level(skill_levels: list[int]) -> int:
    """Global level = floor(sum of all skill levels / 4). Max 100."""
    return min(100, math.floor(sum(skill_levels) / 4))


# Base XP values per activity type
BASE_XP = {
    # Fitness
    "workout_short": 80,       # 30 min workout
    "workout_full": 150,       # 60+ min workout
    "sport": 120,              # volleyball, basketball, etc.
    "light_activity": 40,      # walk, stretch
    "pr_bonus": 300,           # personal record bonus

    # Code
    "code_short": 60,          # 30 min coding
    "code_hour": 100,          # 1 hour coding
    "code_long": 150,          # 2+ hours coding
    "ship_feature": 200,       # bonus for shipping
    "complete_project": 500,   # bonus for completing a project

    # Career
    "job_application": 100,
    "networking": 120,
    "cert_study": 100,         # per hour
    "interview": 250,
    "pass_cert": 1000,

    # Social
    "quality_hangout": 80,     # 2+ hours
    "catch_up_call": 60,
    "meet_new_person": 100,

    # Finance
    "log_budget": 50,
    "learn_investing": 70,
    "make_investment": 100,
    "savings_milestone": 200,

    # Sleep
    "sleep_6_7h": 50,
    "sleep_7_8h": 80,
    "sleep_8h_plus": 100,
    "sleep_before_midnight": 30,  # bonus

    # Reading (page-based — 20 XP per session + 2 XP per page)
    "reading_session_base": 20,     # for showing up at all
    "reading_per_page": 2,          # per page read (30 pages = 80 XP total, ~= workout_short)
    "finish_book_short": 100,       # <200 pages
    "finish_book_medium": 200,      # 200-400 pages
    "finish_book_long": 350,        # 400-600 pages
    "finish_book_epic": 500,        # 600+ pages
    "reading_goal_complete": 500,   # annual books goal hit

    # Nutrition
    "log_meal": 20,
    "log_all_meals": 80,
    "cook_healthy": 70,
    "meal_prep": 120,
}


SKILL_COLORS = {
    "fitness": "#EF4444",      # red-orange
    "code": "#3B82F6",         # electric blue
    "career": "#F59E0B",       # gold/amber
    "social": "#22C55E",       # green
    "finance": "#14B8A6",      # teal
    "sleep": "#A855F7",        # soft purple
    "reading": "#EAB308",      # warm yellow
    "nutrition": "#84CC16",    # lime green
    "mindfulness": "#6366F1",  # indigo
}
