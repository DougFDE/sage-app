"""
Parses a user's natural language log entry into structured activity data,
awards XP, and generates SAGE's reply.
"""
import json
import anthropic
from app.core.config import settings
from app.core.xp import BASE_XP

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

LOG_PARSE_SYSTEM = """You are SAGE's log parsing engine. Your job is to parse a user's activity log into structured data.

Given a user's free-text log, return a JSON object with this exact structure:
{
  "activities": [
    {
      "skill": "<one of: fitness, code, career, social, finance, sleep, reading, nutrition>",
      "activity_type": "<closest match from the activity types list>",
      "xp": <integer XP amount>,
      "notes": "<brief description of what was logged>",
      "bonus_xp": <integer, 0 if no bonus applies>,
      "bonus_reason": "<what triggered the bonus, or null>"
    }
  ],
  "total_xp": <sum of all xp + bonus_xp>,
  "confidence": <float 0.0-1.0 — how confident you are in this parse>,
  "clarifying_question": "<a short question to confirm your interpretation, or null if confidence >= 0.75>",
  "sage_reply": "<SAGE's 1-3 sentence response — witty, specific, short>"
}

Confidence rules:
- 1.0: log is completely explicit (e.g. "ran 5 miles", "slept 8 hours", "coded for 2 hours")
- 0.75-0.99: clear activity, minor ambiguity (e.g. "went to the gym" — type/duration unclear but skill is obvious)
- 0.50-0.74: vague or multi-interpretable (e.g. "did stuff today", "was productive", "worked on things")
- Below 0.50: so vague it could be anything

When confidence < 0.75:
- Set clarifying_question to a SHORT confirmation of your best guess: "Counting that as a light gym session (+40 Fitness XP). Right?"
- sage_reply should be the clarifying_question — SAGE asks for confirmation, does not celebrate yet
- Still fill out activities with your best guess so it can be confirmed without re-parsing

When confidence >= 0.75:
- Set clarifying_question to null
- sage_reply should be SAGE's normal reaction to what was logged

Activity types and base XP values:
""" + json.dumps(BASE_XP, indent=2) + """

Rules:
- Map the user's words to the closest activity type
- If intensity is unclear, default to the moderate option
- If multiple skills are mentioned, create one entry per skill
- sage_reply must be specific to what they actually logged — no generic praise
- sage_reply should be 1-3 sentences, punchy, with personality
- Never use em dashes in sage_reply
- Return only valid JSON, no markdown, no explanation
"""

BULK_PARSE_SYSTEM = """You are SAGE's bulk log parser. The user is dumping multiple days of activity at once.

Today's date will be provided. Parse the dump into separate day entries, resolving relative day references
("Monday", "yesterday", "last Tuesday", etc.) to actual ISO dates based on today's date.

Return a JSON array — one object per day that had activity. Days with no activity should be omitted.

Each day object:
{
  "date": "<ISO date, e.g. 2026-04-14>",
  "day_label": "<human label, e.g. 'Monday' or 'April 14'>",
  "activities": [
    {
      "skill": "<one of: fitness, code, career, social, finance, sleep, reading, nutrition>",
      "activity_type": "<closest match from the activity types list>",
      "xp": <integer>,
      "notes": "<brief description>",
      "bonus_xp": <integer, 0 if none>,
      "bonus_reason": "<string or null>"
    }
  ],
  "total_xp": <sum for this day>
}

After the array, also include a top-level "sage_reply" key — SAGE's response to the whole week dump.
So the full return shape is:
{
  "days": [ ...day objects... ],
  "sage_reply": "<2-4 sentences summarizing the week, specific, punchy — no em dashes>"
}

Activity types and base XP values:
""" + json.dumps(BASE_XP, indent=2) + """

Rules:
- If the user mentions the same skill multiple times on one day, combine into one activity entry
- If a day is vague, use moderate defaults
- Never use em dashes in sage_reply
- Return only valid JSON, no markdown, no explanation
"""


def parse_log(raw_input: str, user_context: dict) -> dict:
    """
    Parse a single user log entry.
    user_context: dict with user name, active_skills, current quest info
    """
    user_message = f"""User: {user_context.get('name', 'User')}
Active skills: {', '.join(user_context.get('active_skills', []))}
Active quests: {user_context.get('active_quests_summary', 'none')}

Log entry: {raw_input}"""

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=1024,
        system=LOG_PARSE_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def parse_bulk_log(raw_input: str, user_context: dict, today_iso: str) -> dict:
    """
    Parse a multi-day activity dump.
    Returns {"days": [...], "sage_reply": "..."}
    """
    user_message = f"""Today's date: {today_iso}
User: {user_context.get('name', 'User')}
Active skills: {', '.join(user_context.get('active_skills', []))}

Weekly dump:
{raw_input}"""

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=2048,
        system=BULK_PARSE_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())
