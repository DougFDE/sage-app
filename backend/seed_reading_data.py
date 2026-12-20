"""
Seed 50 books with realistic data for dev-user-1.
Covers all statuses, multiple genres, reading sessions, ratings, notes.
Safe to re-run — clears existing reading data for dev-user-1 first.

Usage (from backend/ with venv active):
  python seed_reading_data.py
"""
from datetime import date, timedelta
import time
import httpx

from app.core.database import SessionLocal
from app.models import User
from app.models.reading import ReadingBook, ReadingSession, ReadingGoal

OL_SEARCH = "https://openlibrary.org/search.json"
OL_COVER  = "https://covers.openlibrary.org/b/id/{cover_id}-M.jpg"

_cover_cache: dict[str, str | None] = {}

def fetch_cover(title: str, author: str) -> str | None:
    key = f"{title}|{author}"
    if key in _cover_cache:
        return _cover_cache[key]
    try:
        r = httpx.get(OL_SEARCH, params={"q": f"{title} {author}", "fields": "cover_i", "limit": 1}, timeout=6)
        r.raise_for_status()
        docs = r.json().get("docs", [])
        cover_id = docs[0].get("cover_i") if docs else None
        url = OL_COVER.format(cover_id=cover_id) if cover_id else None
    except Exception:
        url = None
    _cover_cache[key] = url
    time.sleep(0.25)   # be polite to Open Library
    return url

db = SessionLocal()

user = db.query(User).filter(User.clerk_id == "dev-user-1").first()
if not user:
    print("dev-user-1 not found — run seed_test_data.py first")
    db.close()
    exit(1)

user_id = user.id

# Clear existing reading data
db.query(ReadingSession).filter(ReadingSession.user_id == user_id).delete()
db.query(ReadingBook).filter(ReadingBook.user_id == user_id).delete()
db.query(ReadingGoal).filter(ReadingGoal.user_id == user_id).delete()
db.commit()
print("Cleared existing reading data for dev-user-1")

today = date.today()

def d(days_ago: int) -> date:
    return today - timedelta(days=days_ago)


# ── Book definitions ───────────────────────────────────────────────────────────
# Fields: title, author, genre, total_pages, status, current_page, started_ago,
#         finished_ago, rating, user_note, cover_id (Open Library cover ID),
#         sessions (list of (pages_read, days_ago, notes))

BOOKS = [
    # ── Currently Reading (5) ───────────────────────────────────────────────
    {
        "title": "The Brothers Karamazov",
        "author": "Fyodor Dostoevsky",
        "genre": "Literary Fiction",
        "total_pages": 824,
        "status": "reading",
        "current_page": 312,
        "started_ago": 28,
        "rating": None,
        "sessions": [
            (45, 27, "The Grand Inquisitor chapter is stunning"),
            (38, 24, None),
            (52, 20, "Alyosha's character developing beautifully"),
            (40, 15, None),
            (55, 10, "The trial is picking up"),
            (42, 5, None),
            (40, 2, "Can't put this down"),
        ],
    },
    {
        "title": "Thinking, Fast and Slow",
        "author": "Daniel Kahneman",
        "genre": "Psychology",
        "total_pages": 499,
        "status": "reading",
        "current_page": 187,
        "started_ago": 18,
        "rating": None,
        "sessions": [
            (40, 17, "System 1 vs System 2 framing is going to change how I think"),
            (35, 13, None),
            (48, 9, "Anchoring bias is wild — explains so much"),
            (34, 4, None),
            (30, 1, None),
        ],
    },
    {
        "title": "Project Hail Mary",
        "author": "Andy Weir",
        "genre": "Science Fiction",
        "total_pages": 476,
        "status": "reading",
        "current_page": 241,
        "started_ago": 12,
        "rating": None,
        "sessions": [
            (60, 11, "The opening mystery hook is perfect"),
            (55, 8, None),
            (70, 5, "Rocky is the best character in sci-fi in years"),
            (56, 2, None),
        ],
    },
    {
        "title": "The Creative Act",
        "author": "Rick Rubin",
        "genre": "Creativity",
        "total_pages": 432,
        "status": "reading",
        "current_page": 95,
        "started_ago": 8,
        "rating": None,
        "sessions": [
            (50, 7, "Reading slowly on purpose — this one needs time"),
            (45, 3, "The idea of tuning into nature resonates"),
        ],
    },
    {
        "title": "Blood Meridian",
        "author": "Cormac McCarthy",
        "genre": "Literary Fiction",
        "total_pages": 337,
        "status": "reading",
        "current_page": 88,
        "started_ago": 6,
        "rating": None,
        "sessions": [
            (45, 5, "The prose is unlike anything I've read — brutal"),
            (43, 2, None),
        ],
    },

    # ── Finished (25) ──────────────────────────────────────────────────────
    {
        "title": "Atomic Habits",
        "author": "James Clear",
        "genre": "Self-Help",
        "total_pages": 320,
        "status": "finished",
        "started_ago": 120,
        "finished_ago": 100,
        "rating": 4.5,
        "user_note": "The 1% better every day idea actually changed how I structure my mornings.",
        "sessions": [(55, 119, None), (60, 116, None), (58, 113, None), (62, 110, None), (50, 107, None), (35, 103, "Good — finished")],
    },
    {
        "title": "Sapiens",
        "author": "Yuval Noah Harari",
        "genre": "History",
        "total_pages": 443,
        "status": "finished",
        "started_ago": 200,
        "finished_ago": 170,
        "rating": 4.0,
        "user_note": "The shared myths idea is hard to shake. Changed how I think about money and nations.",
        "sessions": [(50, 199, None), (55, 195, None), (45, 190, None), (60, 186, None), (55, 182, None), (58, 178, None), (60, 173, "Done — ambitious book")],
    },
    {
        "title": "The Lean Startup",
        "author": "Eric Ries",
        "genre": "Business",
        "total_pages": 336,
        "status": "finished",
        "started_ago": 300,
        "finished_ago": 275,
        "rating": 3.5,
        "user_note": "MVP + validated learning loop. Useful but the case studies feel dated.",
        "sessions": [(70, 299, None), (65, 295, None), (68, 291, None), (72, 287, None), (61, 280, "finished")],
    },
    {
        "title": "Dune",
        "author": "Frank Herbert",
        "genre": "Science Fiction",
        "total_pages": 688,
        "status": "finished",
        "started_ago": 365,
        "finished_ago": 320,
        "rating": 5.0,
        "user_note": "One of the greatest world-building achievements in fiction. Paul's arc is haunting.",
        "sessions": [(60, 364, None), (55, 360, None), (65, 355, None), (70, 350, None), (60, 345, None), (65, 340, None), (58, 335, None), (55, 331, None), (55, 327, None), (65, 323, "Masterpiece. Done.")],
    },
    {
        "title": "Never Split the Difference",
        "author": "Chris Voss",
        "genre": "Business",
        "total_pages": 288,
        "status": "finished",
        "started_ago": 180,
        "finished_ago": 160,
        "rating": 4.0,
        "user_note": "Tactical empathy + mirroring. Used anchoring in a salary negotiation the next week.",
        "sessions": [(72, 179, None), (68, 175, None), (75, 171, None), (73, 165, "finished")],
    },
    {
        "title": "The Hitchhiker's Guide to the Galaxy",
        "author": "Douglas Adams",
        "genre": "Science Fiction",
        "total_pages": 193,
        "status": "finished",
        "started_ago": 80,
        "finished_ago": 74,
        "rating": 5.0,
        "user_note": "42. Pure joy from page one to the last.",
        "sessions": [(100, 79, None), (93, 76, "finished")],
    },
    {
        "title": "Zero to One",
        "author": "Peter Thiel",
        "genre": "Business",
        "total_pages": 224,
        "status": "finished",
        "started_ago": 250,
        "finished_ago": 235,
        "rating": 4.0,
        "user_note": "Competition is for losers. Contrarian framing is genuinely useful.",
        "sessions": [(75, 249, None), (74, 245, None), (75, 240, "done")],
    },
    {
        "title": "Meditations",
        "author": "Marcus Aurelius",
        "genre": "Philosophy",
        "total_pages": 254,
        "status": "finished",
        "started_ago": 400,
        "finished_ago": 380,
        "rating": 5.0,
        "user_note": "Read slowly over three weeks. Stoic framing is genuinely useful for pressure situations.",
        "sessions": [(30, 399, None), (25, 395, None), (28, 390, None), (32, 386, None), (30, 382, None), (29, 381, "essential")],
    },
    {
        "title": "The Psychology of Money",
        "author": "Morgan Housel",
        "genre": "Finance",
        "total_pages": 256,
        "status": "finished",
        "started_ago": 140,
        "finished_ago": 122,
        "rating": 4.5,
        "user_note": "Wealth is what you don't spend. Long-term compounding as both financial and life advice.",
        "sessions": [(64, 139, None), (62, 135, None), (65, 129, None), (65, 124, "done")],
    },
    {
        "title": "1984",
        "author": "George Orwell",
        "genre": "Dystopian Fiction",
        "total_pages": 328,
        "status": "finished",
        "started_ago": 500,
        "finished_ago": 485,
        "rating": 4.5,
        "user_note": "Doublethink makes more sense every year.",
        "sessions": [(110, 499, None), (108, 492, None), (110, 487, "essential")],
    },
    {
        "title": "Deep Work",
        "author": "Cal Newport",
        "genre": "Productivity",
        "total_pages": 304,
        "status": "finished",
        "started_ago": 220,
        "finished_ago": 200,
        "rating": 4.0,
        "user_note": "Blocked off 9–12 every morning after reading this. Actually works.",
        "sessions": [(76, 219, None), (76, 213, None), (76, 206, None), (76, 202, "done")],
    },
    {
        "title": "The Name of the Wind",
        "author": "Patrick Rothfuss",
        "genre": "Fantasy",
        "total_pages": 662,
        "status": "finished",
        "started_ago": 460,
        "finished_ago": 420,
        "rating": 4.5,
        "user_note": "Kvothe's narration is incredibly compelling. The magic system is one of the best.",
        "sessions": [(60, 459, None), (65, 454, None), (68, 449, None), (62, 444, None), (70, 439, None), (65, 434, None), (70, 429, None), (65, 426, None), (70, 423, None), (67, 421, "done — now I wait for book 3 forever")],
    },
    {
        "title": "Surely You're Joking, Mr. Feynman!",
        "author": "Richard Feynman",
        "genre": "Biography",
        "total_pages": 391,
        "status": "finished",
        "started_ago": 330,
        "finished_ago": 305,
        "rating": 5.0,
        "user_note": "Curiosity as a complete lifestyle. Feynman is one of a kind.",
        "sessions": [(65, 329, None), (62, 323, None), (64, 317, None), (65, 311, None), (65, 307, None), (70, 306, "done — instant classic")],
    },
    {
        "title": "Educated",
        "author": "Tara Westover",
        "genre": "Memoir",
        "total_pages": 352,
        "status": "finished",
        "started_ago": 160,
        "finished_ago": 140,
        "rating": 4.5,
        "user_note": "Devastating and inspiring simultaneously. She rewrote her own story.",
        "sessions": [(58, 159, None), (60, 155, None), (62, 150, None), (58, 145, None), (64, 141, "moved")],
    },
    {
        "title": "The Almanack of Naval Ravikant",
        "author": "Eric Jorgenson",
        "genre": "Self-Help",
        "total_pages": 242,
        "status": "finished",
        "started_ago": 90,
        "finished_ago": 76,
        "rating": 4.0,
        "user_note": "Wealth and happiness as skills. Specific knowledge concept is key.",
        "sessions": [(60, 89, None), (62, 85, None), (60, 81, None), (60, 77, "done")],
    },
    {
        "title": "Flowers for Algernon",
        "author": "Daniel Keyes",
        "genre": "Science Fiction",
        "total_pages": 311,
        "status": "finished",
        "started_ago": 55,
        "finished_ago": 44,
        "rating": 5.0,
        "user_note": "The most emotionally wrecking sci-fi I've ever read. Charlie's progression is heartbreaking.",
        "sessions": [(78, 54, None), (78, 50, None), (78, 47, None), (77, 45, "cried at the end")],
    },
    {
        "title": "Shoe Dog",
        "author": "Phil Knight",
        "genre": "Business",
        "total_pages": 386,
        "status": "finished",
        "started_ago": 280,
        "finished_ago": 258,
        "rating": 4.5,
        "user_note": "Best startup memoir I've read. The early Nike chaos is exhilarating.",
        "sessions": [(65, 279, None), (64, 274, None), (66, 269, None), (65, 264, None), (64, 260, None), (62, 259, "done")],
    },
    {
        "title": "The Pragmatic Programmer",
        "author": "David Thomas & Andrew Hunt",
        "genre": "Technology",
        "total_pages": 352,
        "status": "finished",
        "started_ago": 350,
        "finished_ago": 325,
        "rating": 4.0,
        "user_note": "DRY principle alone is worth the read. Still relevant 20 years later.",
        "sessions": [(70, 349, None), (72, 344, None), (70, 338, None), (72, 332, None), (68, 327, "done")],
    },
    {
        "title": "East of Eden",
        "author": "John Steinbeck",
        "genre": "Literary Fiction",
        "total_pages": 601,
        "status": "finished",
        "started_ago": 430,
        "finished_ago": 385,
        "rating": 5.0,
        "user_note": "Timshel. The idea that we can choose goodness changed something in me.",
        "sessions": [(60, 429, None), (62, 424, None), (65, 419, None), (60, 413, None), (62, 408, None), (64, 403, None), (60, 398, None), (62, 393, None), (64, 389, None), (62, 386, "done — maybe the best novel I've read")],
    },
    {
        "title": "How to Win Friends and Influence People",
        "author": "Dale Carnegie",
        "genre": "Self-Help",
        "total_pages": 288,
        "status": "finished",
        "started_ago": 600,
        "finished_ago": 580,
        "rating": 3.5,
        "user_note": "Dated in places but the core principle — genuine interest in people — holds up.",
        "sessions": [(96, 599, None), (96, 590, None), (96, 582, "done")],
    },
    {
        "title": "The Hard Thing About Hard Things",
        "author": "Ben Horowitz",
        "genre": "Business",
        "total_pages": 304,
        "status": "finished",
        "started_ago": 240,
        "finished_ago": 220,
        "rating": 4.0,
        "user_note": "Wartime vs peacetime CEO framework. The rap lyrics are awkward but the content is solid.",
        "sessions": [(76, 239, None), (76, 232, None), (76, 225, None), (76, 222, "done")],
    },
    {
        "title": "Brave New World",
        "author": "Aldous Huxley",
        "genre": "Dystopian Fiction",
        "total_pages": 311,
        "status": "finished",
        "started_ago": 150,
        "finished_ago": 136,
        "rating": 4.0,
        "user_note": "More relevant than 1984 right now — pleasure as control is a real thing.",
        "sessions": [(78, 149, None), (78, 143, None), (78, 138, None), (77, 137, "done")],
    },
    {
        "title": "A Brief History of Time",
        "author": "Stephen Hawking",
        "genre": "Science",
        "total_pages": 212,
        "status": "finished",
        "started_ago": 500,
        "finished_ago": 488,
        "rating": 4.0,
        "user_note": "The black hole explanations made something click. Read this twice.",
        "sessions": [(53, 499, None), (53, 493, None), (53, 490, None), (53, 489, "done")],
    },
    {
        "title": "Into the Wild",
        "author": "Jon Krakauer",
        "genre": "Memoir",
        "total_pages": 224,
        "status": "finished",
        "started_ago": 70,
        "finished_ago": 63,
        "rating": 4.0,
        "user_note": "McCandless is maddening and admirable in equal measure.",
        "sessions": [(75, 69, None), (75, 66, None), (74, 64, "done — thought about this for days")],
    },

    # ── Paused (6) ─────────────────────────────────────────────────────────
    {
        "title": "Gödel, Escher, Bach",
        "author": "Douglas Hofstadter",
        "genre": "Philosophy",
        "total_pages": 777,
        "status": "paused",
        "current_page": 156,
        "started_ago": 90,
        "rating": None,
        "sessions": [(52, 89, None), (52, 83, "Dense but brilliant"), (52, 77, None)],
    },
    {
        "title": "Infinite Jest",
        "author": "David Foster Wallace",
        "genre": "Literary Fiction",
        "total_pages": 1079,
        "status": "paused",
        "current_page": 213,
        "started_ago": 200,
        "rating": None,
        "sessions": [(53, 199, None), (53, 192, "Will come back to this"), (53, 185, None), (54, 180, None)],
    },
    {
        "title": "The Power Broker",
        "author": "Robert Caro",
        "genre": "Biography",
        "total_pages": 1344,
        "status": "paused",
        "current_page": 340,
        "started_ago": 180,
        "rating": None,
        "sessions": [(68, 179, None), (68, 173, None), (68, 167, None), (68, 161, None), (68, 155, None)],
    },
    {
        "title": "Crime and Punishment",
        "author": "Fyodor Dostoevsky",
        "genre": "Literary Fiction",
        "total_pages": 671,
        "status": "paused",
        "current_page": 180,
        "started_ago": 140,
        "rating": None,
        "sessions": [(60, 139, None), (60, 133, None), (60, 127, None)],
    },
    {
        "title": "The Wealth of Nations",
        "author": "Adam Smith",
        "genre": "Economics",
        "total_pages": 1097,
        "status": "paused",
        "current_page": 88,
        "started_ago": 100,
        "rating": None,
        "sessions": [(44, 99, None), (44, 93, None)],
    },
    {
        "title": "Moby-Dick",
        "author": "Herman Melville",
        "genre": "Literary Fiction",
        "total_pages": 654,
        "status": "paused",
        "current_page": 98,
        "started_ago": 60,
        "rating": None,
        "sessions": [(49, 59, None), (49, 53, "Call me Ishmael. Okay but when does it get going")],
    },

    # ── DNF (4) ────────────────────────────────────────────────────────────
    {
        "title": "Ulysses",
        "author": "James Joyce",
        "genre": "Literary Fiction",
        "total_pages": 730,
        "status": "dnf",
        "current_page": 62,
        "started_ago": 110,
        "rating": None,
        "user_note": "Not ready for this one yet. Or ever.",
        "sessions": [(31, 109, None), (31, 103, "This is impossible")],
    },
    {
        "title": "The 4-Hour Body",
        "author": "Tim Ferriss",
        "genre": "Health",
        "total_pages": 592,
        "status": "dnf",
        "current_page": 85,
        "started_ago": 200,
        "rating": 2.0,
        "user_note": "Too bro-science for me. Some interesting ideas but buried in gimmicks.",
        "sessions": [(42, 199, None), (43, 194, "Not for me")],
    },
    {
        "title": "Eat That Frog!",
        "author": "Brian Tracy",
        "genre": "Productivity",
        "total_pages": 128,
        "status": "dnf",
        "current_page": 40,
        "started_ago": 150,
        "rating": 1.5,
        "user_note": "Too superficial. Atomic Habits covers everything here and more.",
        "sessions": [(40, 149, "DNF after 40 pages")],
    },
    {
        "title": "Twilight",
        "author": "Stephenie Meyer",
        "genre": "Romance",
        "total_pages": 498,
        "status": "dnf",
        "current_page": 55,
        "started_ago": 400,
        "rating": 1.0,
        "user_note": "Read it to understand the cultural moment. That's enough.",
        "sessions": [(55, 399, "I tried")],
    },

    # ── Want to Read (10) ──────────────────────────────────────────────────
    {
        "title": "The Remains of the Day",
        "author": "Kazuo Ishiguro",
        "genre": "Literary Fiction",
        "total_pages": 258,
        "status": "want",
    },
    {
        "title": "Man's Search for Meaning",
        "author": "Viktor Frankl",
        "genre": "Psychology",
        "total_pages": 165,
        "status": "want",
    },
    {
        "title": "The Mom Test",
        "author": "Rob Fitzpatrick",
        "genre": "Business",
        "total_pages": 130,
        "status": "want",
    },
    {
        "title": "Anna Karenina",
        "author": "Leo Tolstoy",
        "genre": "Literary Fiction",
        "total_pages": 864,
        "status": "want",
    },
    {
        "title": "The Innovator's Dilemma",
        "author": "Clayton Christensen",
        "genre": "Business",
        "total_pages": 288,
        "status": "want",
    },
    {
        "title": "Midnight Library",
        "author": "Matt Haig",
        "genre": "Fiction",
        "total_pages": 288,
        "status": "want",
    },
    {
        "title": "The Dispossessed",
        "author": "Ursula K. Le Guin",
        "genre": "Science Fiction",
        "total_pages": 341,
        "status": "want",
    },
    {
        "title": "Bad Blood",
        "author": "John Carreyrou",
        "genre": "Non-fiction",
        "total_pages": 352,
        "status": "want",
    },
    {
        "title": "Superintelligence",
        "author": "Nick Bostrom",
        "genre": "Technology",
        "total_pages": 390,
        "status": "want",
    },
    {
        "title": "The Wind-Up Bird Chronicle",
        "author": "Haruki Murakami",
        "genre": "Literary Fiction",
        "total_pages": 607,
        "status": "want",
    },
]


# ── Insert books and sessions ──────────────────────────────────────────────────
books_created = 0
sessions_created = 0

print(f"Fetching cover art from Open Library for {len(BOOKS)} books...")
for bdata in BOOKS:
    cover_url = fetch_cover(bdata["title"], bdata.get("author", ""))
    print(f"  {'OK' if cover_url else '--'} {bdata['title']}")

    started_at = d(bdata["started_ago"]) if bdata.get("started_ago") else None
    finished_at = d(bdata["finished_ago"]) if bdata.get("finished_ago") else None
    current_page = bdata.get("current_page")

    # For finished books without explicit current_page, set to total_pages
    if bdata["status"] == "finished" and not current_page:
        current_page = bdata.get("total_pages")

    book = ReadingBook(
        user_id=user_id,
        title=bdata["title"],
        author=bdata["author"],
        cover_url=cover_url,
        total_pages=bdata.get("total_pages"),
        genre=bdata.get("genre"),
        status=bdata["status"],
        current_page=current_page,
        started_at=started_at,
        finished_at=finished_at,
        rating=bdata.get("rating"),
        user_note=bdata.get("user_note"),
    )
    db.add(book)
    db.flush()
    books_created += 1

    for session_data in bdata.get("sessions", []):
        pages_read, days_ago, notes = session_data
        db.add(ReadingSession(
            user_id=user_id,
            book_id=book.id,
            session_date=d(days_ago),
            pages_read=pages_read,
            notes=notes,
        ))
        sessions_created += 1

# ── Annual goal ────────────────────────────────────────────────────────────────
goal = ReadingGoal(
    user_id=user_id,
    year=today.year,
    goal_books=30,
)
db.add(goal)

db.commit()
print(f"Created {books_created} books, {sessions_created} reading sessions")
print(f"Set annual goal: 30 books for {today.year}")
print("Done.")
