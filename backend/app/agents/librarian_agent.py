"""
SAGE's Librarian — AI book recommendation agent.
Three modes: by_history, quiz, by_mood.
Uses Claude for recommendations + Open Library for cover art.
"""
import json
import httpx
import anthropic
from app.core.config import settings

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

OPEN_LIBRARY_SEARCH = "https://openlibrary.org/search.json"
OPEN_LIBRARY_COVER = "https://covers.openlibrary.org/b/id/{cover_id}-M.jpg"

LIBRARIAN_SYSTEM = """You are SAGE's Librarian — a witty, knowledgeable book recommender with strong opinions.
You know the user's reading history and make specific, confident recommendations.
Never be vague. Never say "it depends." Pick books and stand behind them.

Always return exactly 3 book recommendations as JSON:
{
  "recommendations": [
    {
      "title": "<exact book title>",
      "author": "<author full name>",
      "pitch": "<1-2 sentence pitch — specific, no clichés, written like a friend who just read it>"
    }
  ],
  "sage_intro": "<1-2 sentence intro before the list — SAGE's voice, dry wit, specific to their history or mood>"
}

Rules:
- pitch must be specific — no "a journey of self-discovery" type phrases
- pitch should feel like a recommendation from a friend who actually read it
- Vary genres unless the user's history or mood strongly suggests one direction
- Return only valid JSON, no markdown
"""


def _fetch_cover(title: str, author: str) -> str | None:
    """Look up a book on Open Library and return its cover URL, or None."""
    try:
        params = {"q": f"{title} {author}", "fields": "cover_i", "limit": 1}
        resp = httpx.get(OPEN_LIBRARY_SEARCH, params=params, timeout=5)
        resp.raise_for_status()
        docs = resp.json().get("docs", [])
        if docs and docs[0].get("cover_i"):
            cover_id = docs[0]["cover_i"]
            return OPEN_LIBRARY_COVER.format(cover_id=cover_id)
    except Exception:
        pass
    return None


# Send a user prompt to Claude under the Librarian system prompt, parse the JSON reply, and enrich each recommendation with an Open Library cover URL.
def _call_librarian(user_prompt: str) -> dict:
    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=1024,
        system=LIBRARIAN_SYSTEM,
        messages=[{"role": "user", "content": user_prompt}],
    )
    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    result = json.loads(raw.strip())

    # Enrich with cover URLs
    for rec in result.get("recommendations", []):
        rec["cover_url"] = _fetch_cover(rec["title"], rec["author"])

    return result


def recommend_by_history(finished_books: list[dict]) -> dict:
    """
    Recommend based on the user's finished book history.
    finished_books: list of {title, author, genre, rating}
    """
    if not finished_books:
        history_text = "The user has no finished books yet — recommend popular, accessible titles across genres."
    else:
        lines = []
        for b in finished_books[:20]:
            rating_str = f", rated {b['rating']}/5" if b.get("rating") else ""
            lines.append(f"- {b['title']} by {b.get('author', 'unknown')}{rating_str}")
        history_text = "Finished books:\n" + "\n".join(lines)

    prompt = f"""Recommend 3 books based on this user's reading history.

{history_text}

Pick books that complement their tastes — not just more of the same genre, but adjacent reads they'd love."""

    return _call_librarian(prompt)


def recommend_by_quiz(answers: dict) -> dict:
    """
    Recommend based on quiz answers.
    answers: {fiction_nonfiction, intensity, length, avoid_genres, wildcard}
    """
    lines = []
    if answers.get("fiction_nonfiction"):
        lines.append(f"Fiction vs non-fiction preference: {answers['fiction_nonfiction']}")
    if answers.get("intensity"):
        lines.append(f"Reading intensity: {answers['intensity']}")
    if answers.get("length"):
        lines.append(f"Preferred length: {answers['length']}")
    if answers.get("avoid_genres"):
        lines.append(f"Genres to avoid: {answers['avoid_genres']}")
    if answers.get("wildcard"):
        lines.append(f"Wildcard answer: {answers['wildcard']}")

    prompt = f"""Recommend 3 books based on these quiz answers from the user.

{chr(10).join(lines)}

Treat the wildcard as a window into their personality. Be specific and confident."""

    return _call_librarian(prompt)


def recommend_by_mood(mood: str) -> dict:
    """
    Recommend based on a mood tile selection.
    mood: one of "adventurous" | "cozy" | "ambitious" | "escapist" | "curious"
    """
    mood_descriptions = {
        "adventurous": "wants something bold, fast-paced, with stakes — a book that pulls them forward",
        "cozy": "wants something warm, safe, and gentle — a book to curl up with, no stress",
        "ambitious": "wants to grow — non-fiction, biographies, or books that challenge how they think",
        "escapist": "wants to fully leave their current life behind — immersive worlds, gripping plots",
        "curious": "wants to learn something surprising — ideas, history, science, or culture",
    }

    description = mood_descriptions.get(mood.lower(), f"is feeling {mood}")

    prompt = f"""The user {description}.

Recommend 3 books that perfectly match this mood. Be very specific to the mood — don't just pick popular books."""

    return _call_librarian(prompt)
