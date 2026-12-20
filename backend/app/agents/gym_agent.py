"""
Parses gym session logs into structured exercise/set/rep/weight data.
Only called when the message is detected as a gym session (keyword check first).
"""
import re
import json
import anthropic
from app.core.config import settings

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

# Quick keyword check before making an API call
_GYM_PATTERN = re.compile(
    r'\d+\s*x\s*\d+'                          # 3x5, 3 x 5
    r'|\b(bench|squat|deadlift|press|curl|row|pull.?up|chin.?up|dip|lunge'
    r'|ohp|rdl|sumo|incline|decline|lat|tricep|bicep|shoulder|chest|back'
    r'|leg press|hamstring|glute|calf|barbell|dumbbell|cable|machine'
    r'|sets?|reps?|lbs?|pounds?)\b',
    re.IGNORECASE
)

GYM_PARSE_SYSTEM = """You are SAGE's gym session parser.

Given a user's log message, extract all exercises, sets, reps, and weights into structured JSON.

Return:
{
  "is_gym_session": <true if this is clearly a gym/lifting session, false otherwise>,
  "exercises": [
    {
      "name": "<lowercase exercise name, e.g. 'bench press', 'squat', 'overhead press'>",
      "sets": [
        {
          "set_number": <1-based>,
          "weight_lbs": <float or null for bodyweight>,
          "reps": <integer>
        }
      ]
    }
  ]
}

Rules:
- Normalize exercise names to lowercase common names (e.g. "OHP" → "overhead press", "DL" → "deadlift")
- If user says "3x5 at 185" expand it to 3 identical set objects
- If user says "set 1: 135x8, set 2: 155x6" keep them as separate sets with correct weights
- Bodyweight exercises (pull-ups, dips, push-ups): weight_lbs = null
- If the message is NOT a gym session (e.g. just a run, yoga, walk), set is_gym_session to false and exercises to []
- Return only valid JSON, no markdown
"""


def is_gym_log(text: str) -> bool:
    """Fast keyword check — avoids API call for non-gym messages."""
    return bool(_GYM_PATTERN.search(text))


def epley_1rm(weight_lbs: float, reps: int) -> float:
    """Epley formula for estimated 1-rep max."""
    if reps == 1:
        return weight_lbs
    return round(weight_lbs * (1 + reps / 30), 1)


def parse_gym_session(raw_input: str) -> dict:
    """
    Parse a gym log into structured exercise data.
    Returns {"is_gym_session": bool, "exercises": [...]}
    """
    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=1024,
        system=GYM_PARSE_SYSTEM,
        messages=[{"role": "user", "content": raw_input}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())
