"""
Parses reading session logs into structured book/session data.
Only called when the message is detected as a reading log (keyword check first).
"""
import re
import json
import anthropic
from app.core.config import settings

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

_READING_PATTERN = re.compile(
    r'\b(read|reading|pages?|chapter|book|audiobook|listen(ed|ing)?'
    r'|novel|memoir|biography|nonfiction|fiction|kindle|epub|ebook'
    r'|finish(ed)?\s+\w+|started?\s+\w+)\b',
    re.IGNORECASE
)

READING_PARSE_SYSTEM = """You are SAGE's reading session parser.

Given a user's log message, extract the reading session details into structured JSON.

Return:
{
  "is_reading_session": <true if this is clearly a reading/listening session, false otherwise>,
  "book_title": "<best guess at the book title, or null if not mentioned>",
  "author": "<author name if mentioned, or null>",
  "pages_read": <integer number of pages, or null if not mentioned>,
  "current_page": <integer if user says 'up to page X' or 'on page X', or null>,
  "finished_book": <true if user says they finished/completed the book, false otherwise>,
  "duration_seconds": <integer if user mentions time e.g. '45 min' = 2700, or null>,
  "notes": "<any reflection, quote, or comment the user made about the content, or null>"
}

Rules:
- "audiobook" counts as reading — treat pages_read as null for audio unless pages mentioned
- If user says "read for 30 min" without page count, pages_read is null
- If user says "finished X" assume finished_book = true even if no page count
- notes should capture any non-metadata content (reactions, quotes, thoughts)
- Return only valid JSON, no markdown
"""


def is_reading_log(text: str) -> bool:
    """Fast keyword check — avoids API call for non-reading messages."""
    return bool(_READING_PATTERN.search(text))


def parse_reading_session(raw_input: str) -> dict:
    """
    Parse a reading log into structured session data.
    Returns the parsed dict with is_reading_session, book_title, pages_read, etc.
    """
    response = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=512,
        system=READING_PARSE_SYSTEM,
        messages=[{"role": "user", "content": raw_input}],
    )

    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def compute_reading_xp(pages_read: int | None, finished_book: bool, total_pages: int | None) -> tuple[int, int]:
    """
    Compute (session_xp, finish_bonus_xp) for a reading session.
    session_xp = 20 base + 2 per page
    finish_bonus_xp = tiered by book length (0 if not finishing)
    """
    from app.core.xp import BASE_XP

    session_xp = BASE_XP["reading_session_base"]
    if pages_read:
        session_xp += pages_read * BASE_XP["reading_per_page"]

    finish_bonus = 0
    if finished_book:
        pages = total_pages or pages_read or 0
        if pages < 200:
            finish_bonus = BASE_XP["finish_book_short"]
        elif pages < 400:
            finish_bonus = BASE_XP["finish_book_medium"]
        elif pages < 600:
            finish_bonus = BASE_XP["finish_book_long"]
        else:
            finish_bonus = BASE_XP["finish_book_epic"]

    return session_xp, finish_bonus
