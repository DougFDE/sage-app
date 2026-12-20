"""
TherapistAgent — generates mindfulness content for SAGE.

Uses evidence-based techniques from CBT, ACT, positive psychology, and Stoic philosophy.
This agent is a journaling/reflection scaffold, NOT a therapy replacement.
Crisis keywords trigger a safety redirect, not engagement.

Functions:
  generate_daily_prompt(context)        → today's thought-provoking question
  reframe_entry(entry_text)             → CBT/ACT reframe of a journal entry
  generate_weekly_synthesis(data)       → pattern summary from 7 days of data
  suggest_affirmations(context)         → 5 value-aligned affirmation options
"""

import json
import re
import anthropic
from app.core.config import settings

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

# Crisis keywords — agent outputs safety message instead of engaging
_CRISIS_PATTERN = re.compile(
    r"\b(suicide|kill myself|end my life|self.?harm|cut myself|don't want to live"
    r"|want to die|hopeless|can't go on|no reason to live)\b",
    re.IGNORECASE,
)

CRISIS_MESSAGE = (
    "It sounds like you might be going through something really heavy right now. "
    "SAGE isn't equipped to support this — please reach out to someone who can: "
    "Crisis Text Line (text HOME to 741741) or call/text 988 (Suicide & Crisis Lifeline). "
    "You deserve real support."
)

# ── Prompt templates ────────────────────────────────────────────────────────

DAILY_PROMPT_SYSTEM = """You are SAGE's mindfulness guide — warm, grounded, and direct.
You generate one thought-provoking journaling question per day.

Techniques to rotate through (pick the most fitting for the context provided):
- CBT Socratic questioning: surface automatic thoughts without leading ("What evidence do you have for this belief?")
- ACT values clarification: connect actions to what matters ("What does this tell you about what you care about?")
- Positive psychology: Three Good Things, strengths-based reflection
- Stoic evening review: what went well, what's in my control, what would I do differently
- Open curiosity: gentle questions about patterns, energy, relationships

Rules:
- One question only. No preamble, no "Here's your prompt:". Just the question.
- Under 25 words.
- Never leading or prescriptive. Open-ended.
- If the user seems to be having a rough time (low mood context), ask something grounding rather than aspirational.
- Never ask about productivity or hustle. This is reflection time.
- Return only the question, no quotes, no punctuation other than the question mark.
"""

REFRAME_SYSTEM = """You are SAGE's mindfulness guide helping a user reframe a difficult journal entry.

Apply ONE of these approaches based on what fits the entry:
- CBT cognitive restructuring: gently challenge distorted thinking patterns (catastrophizing, black-and-white, mind-reading)
- ACT defusion: help the user observe the thought without struggling against it ("I notice I'm having the thought that...")
- Stoic reframe: distinguish what's in vs. outside their control, focus on the controllable

Rules:
- 2-4 sentences max. Warm but not sycophantic.
- Never diagnose or label the user.
- Never say "I understand how you feel" or similar hollow validation.
- Offer a concrete alternative perspective or question to sit with.
- Do not repeat the negative thought back verbatim.
- If the entry contains crisis signals (self-harm, suicidal ideation), return the string "CRISIS" only.
- Return only the reframe text, no labels, no "Here's a reframe:".
"""

SYNTHESIS_SYSTEM = """You are SAGE's weekly mindfulness analyst. You receive 7 days of a user's mindfulness data and write a short, honest pattern summary.

Data may include: mood scores (1=Rough to 5=Great), session counts, journal themes (if LLM-enabled), sleep hours.

Rules:
- 3-5 sentences. Conversational, not clinical.
- Lead with the most interesting pattern you notice, not a recap of the data.
- Be specific. "You meditated 5 days and your mood averaged Good on those days vs. Okay on the other two" beats "you had a decent week."
- If data is sparse (all private journals, few sessions), acknowledge it and offer one observation from what IS available.
- Don't be relentlessly positive. If mood was consistently low, say so without catastrophizing.
- End with one open question for the user to sit with.
- Return only the synthesis text.
"""

AFFIRMATION_SYSTEM = """You are SAGE's mindfulness guide. Generate 5 affirmation options for this user based on their context.

Rules:
- Research shows affirmations work best as reminders of existing strengths, not aspirational statements.
- Prefer "I am..." or "I choose..." over "I will become..." or "I am worthy of..."
- Short. Under 10 words each.
- Varied: different themes (resilience, focus, relationships, values, presence).
- Authentic-sounding — not generic motivational poster copy.
- Return a JSON array of 5 strings, no other text. Example:
["I respond, I don't react.", "My effort is enough.", "I am present in this moment.", "I choose clarity over noise.", "I trust my own judgment."]
"""


# Strip any surrounding ```json fence the model emitted, then json.loads the inner payload — defensive parsing for LLM outputs that ignore the no-markdown instruction.
def _clean_json(raw: str):
    raw = raw.strip()
    if raw.startswith("```"):
        parts = raw.split("```")
        raw = parts[1] if len(parts) > 1 else raw
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def generate_daily_prompt(context: dict | None = None) -> str:
    """
    Generate today's journaling prompt.
    context: optional dict with keys: mood_trend (list[int]), recent_themes (str), week_summary (str)
    """
    user_context = ""
    if context:
        if context.get("mood_trend"):
            avg = sum(context["mood_trend"]) / len(context["mood_trend"])
            mood_label = ["", "rough", "low", "okay", "good", "great"][round(avg)]
            user_context += f"User's recent mood trend: {mood_label} (avg {avg:.1f}/5). "
        if context.get("recent_themes"):
            user_context += f"Themes from recent entries: {context['recent_themes']}. "

    user_message = user_context if user_context else "No prior context available. Generate a generally grounding prompt."

    response = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=100,
        system=DAILY_PROMPT_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    )
    return response.content[0].text.strip()


def reframe_entry(entry_text: str) -> str:
    """
    Apply CBT/ACT reframe to a journal entry.
    Returns reframe text, or CRISIS_MESSAGE if crisis keywords detected.
    """
    if _CRISIS_PATTERN.search(entry_text):
        return CRISIS_MESSAGE

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=300,
        system=REFRAME_SYSTEM,
        messages=[{"role": "user", "content": entry_text}],
    )
    result = response.content[0].text.strip()

    # Model may return "CRISIS" if it detects signals we missed
    if result.strip().upper() == "CRISIS":
        return CRISIS_MESSAGE

    return result


def generate_weekly_synthesis(data: dict) -> str:
    """
    Generate a 3-5 sentence weekly pattern summary.
    data: {
        mood_scores: list[int|None],       # 7 values, Mon-Sun, None if not logged
        session_counts: list[int],         # sessions per day
        journal_themes: str | None,        # only if LLM-enabled entries exist
        avg_sleep_hours: float | None,     # from sleep data if available
    }
    """
    summary_parts = []

    mood_logged = [m for m in data.get("mood_scores", []) if m is not None]
    if mood_logged:
        avg = sum(mood_logged) / len(mood_logged)
        labels = ["", "Rough", "Low", "Okay", "Good", "Great"]
        summary_parts.append(f"Mood logged {len(mood_logged)}/7 days, average: {labels[round(avg)]} ({avg:.1f}/5).")

    sessions = data.get("session_counts", [])
    total_sessions = sum(sessions)
    if total_sessions:
        summary_parts.append(f"Mindfulness sessions: {total_sessions} total across the week.")

    if data.get("journal_themes"):
        summary_parts.append(f"Journal themes: {data['journal_themes']}.")

    if data.get("avg_sleep_hours"):
        summary_parts.append(f"Average sleep: {data['avg_sleep_hours']:.1f} hours.")

    if not summary_parts:
        return "Not much data to work with this week — even a daily mood check-in gives SAGE something to reflect back to you."

    user_message = " ".join(summary_parts)

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=400,
        system=SYNTHESIS_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    )
    return response.content[0].text.strip()


def suggest_affirmations(context: dict | None = None) -> list[str]:
    """
    Generate 5 affirmation suggestions based on user context.
    context: optional dict with recent_themes, goals
    """
    user_message = "Generate 5 affirmations."
    if context:
        if context.get("recent_themes"):
            user_message = f"Recent journal themes: {context['recent_themes']}. Generate 5 affirmations that resonate with these themes."
        elif context.get("goals"):
            user_message = f"User goals: {', '.join(context['goals'])}. Generate 5 affirmations."

    response = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=200,
        system=AFFIRMATION_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    )
    try:
        return _clean_json(response.content[0].text)
    except Exception:
        # Fallback if JSON parse fails
        return [
            "I respond, I don't react.",
            "My effort is enough.",
            "I am present in this moment.",
            "I choose clarity over noise.",
            "I trust my own judgment.",
        ]
