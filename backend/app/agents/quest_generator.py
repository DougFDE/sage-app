"""
Quest generator agent — creates weekly missions and boss fights.
Adapts difficulty based on the user's recent log history.
"""
import json
import anthropic
from app.core.config import settings
from app.core.xp import BASE_XP

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

QUEST_GEN_SYSTEM = """You are SAGE's quest generation engine.

Given a user's profile and recent activity logs, generate their weekly quests.

Rules:
- Generate 2-4 quests per active skill
- Week 1 (no logs yet): easy entry quests, low bar
- Week 2+: target their baseline activity + 15-25% more
- If they logged nothing for a skill last week: reset to easy entry quest for that skill
- If they completed 80%+ of quests last week: bump difficulty slightly
- Quest names should be fun and game-like, not corporate
- XP rewards should match effort: harder quests = more XP

Return a JSON array of quest objects (no markdown):
[
  {
    "title": "<quest name>",
    "description": "<1 sentence — what to do>",
    "skill": "<skill name>",
    "quest_type": "weekly",
    "xp_reward": <integer>,
    "target": "<human-readable goal, e.g. '3 workouts this week'>"
  }
]

Active XP reference:
""" + json.dumps(BASE_XP, indent=2)


def generate_weekly_quests(user_profile: dict, recent_logs: list[dict]) -> list[dict]:
    """
    Generate weekly quests for a user.
    user_profile: {name, active_skills, goals, weak_spot}
    recent_logs: list of parsed log entries from the past 2 weeks
    """
    prompt = f"""User profile:
{json.dumps(user_profile, indent=2)}

Recent activity logs (past 2 weeks):
{json.dumps(recent_logs, indent=2)}

Generate this week's quests."""

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=2048,
        system=QUEST_GEN_SYSTEM,
        messages=[{"role": "user", "content": prompt}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def generate_boss_fight(goal: str, skill: str, user_name: str) -> dict:
    """
    Turn a big goal into a boss fight quest with a dramatic name.
    """
    system = """You are SAGE naming a boss fight.
Given a user's big goal, return a JSON object with:
{
  "boss_name": "<dramatic game-like boss name for this goal>",
  "title": "<quest title>",
  "description": "<what this boss fight is about — 1 sentence>",
  "max_hp": <integer 100-1000 based on how big the goal is>,
  "xp_reward": <integer — should be large, 500-2000>
}
No markdown. Raw JSON only."""

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=256,
        system=system,
        messages=[{"role": "user", "content": f"User: {user_name}\nGoal: {goal}\nPrimary skill: {skill}"}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())
