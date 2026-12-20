"""
Seed realistic test data for dev-user-1.
Safe to run multiple times — clears existing test data first.

Usage (from backend/ with venv active):
  python seed_test_data.py
"""
import sys
import uuid
from datetime import datetime, date, timezone, timedelta

from app.core.database import SessionLocal
from app.models import User, Skill, Log, Quest, QuestStatus
from app.models.quest import QuestType
from app.models.gym import GymSession, GymSet, PersonalRecord
from app.models.achievement import UserAchievement
from app.models.sleep import SleepLog, SleepTarget
from app.agents.gym_agent import epley_1rm

db = SessionLocal()

# ── Find or create test user ───────────────────────────────────────────────
user = db.query(User).filter(User.clerk_id == "dev-user-1").first()
if not user:
    user = User(
        clerk_id="dev-user-1",
        name="Douglas",
        active_skills=["fitness", "code", "career", "social", "finance", "sleep", "reading", "nutrition", "mindfulness"],
        goals=["Get stronger", "Ship side projects", "Run a half marathon"],
        onboarding_complete=True,
    )
    db.add(user)
    db.flush()
    print("Created dev-user-1")
else:
    print(f"Found dev-user-1 (id: {user.id})")

user_id = user.id

# ── Clear existing test data ───────────────────────────────────────────────
db.query(GymSet).filter(GymSet.user_id == user_id).delete()
db.query(GymSession).filter(GymSession.user_id == user_id).delete()
db.query(PersonalRecord).filter(PersonalRecord.user_id == user_id).delete()
db.query(Log).filter(Log.user_id == user_id).delete()
db.query(Skill).filter(Skill.user_id == user_id).delete()
db.query(Quest).filter(Quest.user_id == user_id).delete()
db.query(UserAchievement).filter(UserAchievement.user_id == user_id).delete()
db.query(SleepLog).filter(SleepLog.user_id == user_id).delete()
db.query(SleepTarget).filter(SleepTarget.user_id == user_id).delete()
print("Cleared existing test data")

# ── Helper ─────────────────────────────────────────────────────────────────
def days_ago(n: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(days=n)

def date_days_ago(n: int) -> date:
    return (datetime.now(timezone.utc) - timedelta(days=n)).date()

# ── Skills & XP ────────────────────────────────────────────────────────────
SKILL_XP = {
    "fitness":   2400,
    "code":      3800,
    "career":    1900,
    "social":    950,
    "finance":   620,
    "sleep":     1100,
    "reading":   1600,
    "nutrition": 480,
}
for name, xp in SKILL_XP.items():
    db.add(Skill(user_id=user_id, name=name, total_xp=xp))
print(f"Added {len(SKILL_XP)} skills")

# ── Gym Sessions ───────────────────────────────────────────────────────────
def add_session(days_back: int, exercises: list[dict]) -> GymSession:
    session = GymSession(user_id=user_id, session_date=date_days_ago(days_back))
    db.add(session)
    db.flush()

    for ex in exercises:
        name = ex["name"]
        for i, (weight, reps) in enumerate(ex["sets"], start=1):
            e1rm = epley_1rm(weight, reps) if weight else None
            db.add(GymSet(
                session_id=session.id,
                user_id=user_id,
                exercise_name=name,
                weight_lbs=weight,
                reps=reps,
                set_number=i,
                estimated_1rm=e1rm,
            ))
    return session

# Push day (9 days ago)
add_session(9, [
    {"name": "bench press",        "sets": [(135, 10), (155, 8), (175, 6), (185, 5)]},
    {"name": "incline dumbbell press", "sets": [(60, 10), (65, 8), (65, 8)]},
    {"name": "overhead press",     "sets": [(85, 8), (95, 6), (100, 5)]},
    {"name": "tricep pushdown",    "sets": [(50, 12), (55, 10), (55, 10)]},
])

# Pull day (7 days ago)
add_session(7, [
    {"name": "deadlift",           "sets": [(185, 5), (225, 5), (255, 3), (275, 3)]},
    {"name": "barbell row",        "sets": [(135, 8), (145, 8), (155, 6)]},
    {"name": "pull-up",            "sets": [(None, 8), (None, 7), (None, 6)]},
    {"name": "bicep curl",         "sets": [(35, 12), (40, 10), (40, 10)]},
])

# Leg day (5 days ago)
add_session(5, [
    {"name": "squat",              "sets": [(135, 8), (185, 5), (205, 5), (225, 4)]},
    {"name": "romanian deadlift",  "sets": [(155, 8), (165, 8), (175, 6)]},
    {"name": "leg press",          "sets": [(270, 10), (290, 10), (310, 8)]},
    {"name": "calf raise",         "sets": [(None, 15), (None, 15), (None, 12)]},
])

# Push day (2 days ago) — new bench PR
add_session(2, [
    {"name": "bench press",        "sets": [(135, 10), (165, 8), (185, 5), (195, 4)]},
    {"name": "incline dumbbell press", "sets": [(65, 10), (70, 8), (70, 7)]},
    {"name": "overhead press",     "sets": [(95, 8), (100, 6), (105, 5)]},
    {"name": "lateral raise",      "sets": [(20, 15), (20, 12), (25, 10)]},
    {"name": "tricep pushdown",    "sets": [(55, 12), (60, 10), (60, 10)]},
])

print("Added 4 gym sessions")

# ── Personal Records ───────────────────────────────────────────────────────
PRs = [
    ("bench press",     195, 4),
    ("deadlift",        275, 3),
    ("squat",           225, 4),
    ("overhead press",  105, 5),
    ("barbell row",     155, 6),
    ("pull-up",         None, 8),
    ("bicep curl",      40, 10),
]
for exercise, weight, reps in PRs:
    e1rm = epley_1rm(weight, reps) if weight else None
    db.add(PersonalRecord(
        user_id=user_id,
        exercise_name=exercise,
        weight_lbs=weight,
        reps=reps,
        estimated_1rm=e1rm,
        achieved_at=days_ago(2),
    ))
print(f"Added {len(PRs)} PRs")

# ── Activity Logs ──────────────────────────────────────────────────────────
LOGS = [
    (12, "fitness",   "Bench 3x5 at 185, squats 3x8 at 225. Solid session.",         150),
    (11, "sleep",     "Slept 8.5 hours, in bed before midnight.",                      100),
    (10, "code",      "2 hours on SAGE backend — built the gym agent.",                150),
    (9,  "fitness",   "Push day. Hit bench, OHP, triceps.",                            150),
    (8,  "reading",   "Read for 45 minutes, Tools of Titans.",                         70),
    (7,  "fitness",   "Pull day. Deadlift PR attempt — 275x3.",                        150),
    (7,  "code",      "3 hours shipping the fitness page.",                            150),
    (6,  "career",    "Read two agent-eval papers, took notes.",               100),
    (5,  "fitness",   "Leg day. Squats, RDLs, leg press.",                             150),
    (5,  "nutrition", "Tracked all meals — hit 185g protein.",                         80),
    (4,  "sleep",     "7.5 hours, solid.",                                             80),
    (4,  "social",    "Dinner with friends, 3 hours out.",                             80),
    (3,  "code",      "Coded for 2 hours on the Strava integration.",                  100),
    (2,  "fitness",   "Push day. New bench PR — 195x4.",                               200),
    (2,  "reading",   "Finished chapter on sleep optimization.",                       70),
    (1,  "career",    "Applied to two AI research roles, customized cover letters.",   100),
    (1,  "nutrition", "Meal prepped for the week, logged everything.",                 120),
]
for days_back, skill, text, xp in LOGS:
    db.add(Log(
        user_id=user_id,
        raw_input=text,
        parsed_activities=[{"skill": skill, "xp": xp, "notes": text}],
        total_xp=xp,
        sage_response="",
        created_at=days_ago(days_back),
    ))
print(f"Added {len(LOGS)} logs")

# ── Active Quests ──────────────────────────────────────────────────────────
QUESTS = [
    dict(
        title="Iron Protocol",
        description="Hit the gym 4 times this week",
        skill="fitness",
        quest_type=QuestType.weekly,
        xp_reward=450,
        progress=0.5,
        target="4 sessions this week",
    ),
    dict(
        title="Ship Something Real",
        description="Log 5 coding sessions this week",
        skill="code",
        quest_type=QuestType.weekly,
        xp_reward=400,
        progress=0.6,
        target="5 coding sessions",
    ),
    dict(
        title="Macro Discipline",
        description="Log all meals 5 days this week",
        skill="nutrition",
        quest_type=QuestType.weekly,
        xp_reward=300,
        progress=0.4,
        target="5 days of full meal logging",
    ),
    dict(
        title="The Launch Day Hydra",
        description="Ship a side project to real users",
        skill="career",
        quest_type=QuestType.boss,
        xp_reward=2000,
        progress=0.18,
        target="Get 10 real users",
        boss_name="The Launch Day Hydra",
        max_hp=1000,
        current_hp=820,
    ),
    dict(
        title="Midnight Regulation",
        description="Sleep before midnight at least 4 nights this week",
        skill="sleep",
        quest_type=QuestType.weekly,
        xp_reward=200,
        progress=0.5,
        target="4 early nights",
    ),
]
for q in QUESTS:
    db.add(Quest(user_id=user_id, status=QuestStatus.active, **q))
print(f"Added {len(QUESTS)} quests")

# ── Sleep Target ──────────────────────────────────────────────────────────
from datetime import time as dtime
db.add(SleepTarget(
    user_id=user_id,
    target_hours=8.0,
    target_bedtime=dtime(23, 0),   # 11pm target
))
print("Added sleep target (8h, 11pm)")

# ── Sleep Logs (30 nights + a few naps) ───────────────────────────────────
# Realistic pattern: mostly 6-8h, a few great nights, a few rough ones

def make_bedtime(days_back: int, hour: int, minute: int = 0) -> datetime:
    d = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    d = d - timedelta(days=days_back)
    return d.replace(hour=hour, minute=minute)

SLEEP_NIGHTS = [
    # (days_back, bedtime_hour, bedtime_min, wake_hour, wake_min, quality, notes)
    # This week — mixed bag
    (0, 23, 15, 7,  0, 3, None),                          # 7h45m, refreshed
    (1, 23, 45, 6, 30, 2, None),                          # 6h45m, okay
    (2, 22, 30, 6, 45, 4, "Really needed that"),          # 8h15m, energized
    (3, 23, 30, 7, 30, 1, "Couldn't wind down"),          # 8h, groggy
    (4, 23,  0, 7, 30, 3, None),                          # 8h30m, refreshed
    (5, 22, 45, 6, 30, 4, None),                          # 7h45m, energized
    (6, 23, 30, 7,  0, 2, None),                          # 7h30m, okay

    # Last week — a rough stretch
    (7,  23, 30, 6, 30, 1, "Late night coding"),          # 7h, groggy
    (8,  23, 45, 7,  0, 2, None),                         # 7h15m, okay
    (9,  23, 30, 7, 30, 2, None),                         # 8h, okay
    (10, 23,  0, 6, 45, 1, "Woke up too early"),          # 7h45m, groggy
    (11, 23, 15, 7,  0, 3, None),                         # 7h45m, refreshed
    (12, 22,  0, 6, 30, 4, None),                         # 8h30m, energized
    (13, 23, 30, 7,  0, 2, "Late weekend night"),         # 7h30m, okay

    # Two weeks ago — mostly decent
    (14, 23,  0, 7, 30, 3, None),                         # 8h30m
    (15, 23, 30, 7,  0, 3, None),                         # 7h30m
    (16, 22, 45, 6, 30, 4, None),                         # 7h45m, energized
    (17, 23,  0, 7,  0, 3, None),                         # 8h
    (18, 23, 45, 6, 45, 2, None),                         # 7h
    (19, 22, 30, 7,  0, 4, "Best sleep in weeks"),        # 8h30m
    (20, 23, 15, 7, 30, 2, "Watched a movie late"),       # 8h15m

    # Three weeks ago — consistent
    (21, 23,  0, 7, 30, 3, None),
    (22, 23, 15, 7,  0, 3, None),
    (23, 22, 45, 7,  0, 4, None),
    (24, 23,  0, 7, 30, 3, None),
    (25, 23, 30, 6, 45, 2, None),
    (26, 22,  0, 6, 30, 4, None),
    (27, 23, 30, 7, 30, 2, None),

    # Four weeks ago
    (28, 23,  0, 7,  0, 3, None),
    (29, 23, 30, 6, 45, 2, None),
    (30, 23,  0, 7, 30, 3, None),
]

for (days_back, bh, bm, wh, wm, quality, notes) in SLEEP_NIGHTS:
    bedtime_dt = make_bedtime(days_back + 1, bh, bm)  # went to bed the night before
    # Wake time: if wake hour < bedtime hour it's next calendar day
    wake_date_offset = days_back if wh < bh or (bh >= 22 and wh < 12) else days_back + 1
    wake_dt = make_bedtime(wake_date_offset, wh, wm)

    # Duration
    diff_minutes = int((wake_dt - bedtime_dt).total_seconds() / 60)
    if diff_minutes <= 0:
        wake_dt += timedelta(days=1)
        diff_minutes = int((wake_dt - bedtime_dt).total_seconds() / 60)

    # sleep_date: if bedtime is after midnight (0-5am), belongs to previous day
    if 0 <= bh < 6:
        sleep_d = date_days_ago(days_back + 1)
    else:
        sleep_d = date_days_ago(days_back)

    db.add(SleepLog(
        user_id=user_id,
        sleep_date=sleep_d,
        bedtime=bedtime_dt,
        wake_time=wake_dt,
        duration_minutes=diff_minutes,
        is_nap=False,
        wake_quality=quality,
        notes=notes,
        source="manual",
    ))

# A few naps
NAP_DATA = [
    (2, 60, "Post-gym recovery nap"),
    (5, 45, None),
    (12, 90, "Weekend nap"),
    (19, 30, None),
]
for (days_back, duration_min, notes) in NAP_DATA:
    db.add(SleepLog(
        user_id=user_id,
        sleep_date=date_days_ago(days_back),
        bedtime=None,
        wake_time=None,
        duration_minutes=duration_min,
        is_nap=True,
        wake_quality=None,
        notes=notes,
        source="manual",
    ))

print(f"Added {len(SLEEP_NIGHTS)} sleep nights + {len(NAP_DATA)} naps")

# ── Commit ─────────────────────────────────────────────────────────────────
db.commit()
db.close()

print("\nSeed complete. dev-user-1 is ready for testing.")
