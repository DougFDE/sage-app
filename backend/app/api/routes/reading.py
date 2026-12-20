from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime, timezone
import httpx

from app.core.database import get_db
from app.core.xp import BASE_XP, level_from_xp
from app.core.titles import get_skill_title
from app.models import User, Skill
from app.models.reading import ReadingBook, ReadingSession, ReadingGoal
from app.agents.reading_agent import compute_reading_xp
from app.agents.librarian_agent import recommend_by_history, recommend_by_quiz, recommend_by_mood

router = APIRouter(prefix="/reading", tags=["reading"])

OPEN_LIBRARY_SEARCH = "https://openlibrary.org/search.json"
OPEN_LIBRARY_COVER = "https://covers.openlibrary.org/b/id/{cover_id}-M.jpg"


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class AddBookBody(BaseModel):
    title: str
    author: Optional[str] = None
    open_library_id: Optional[str] = None
    cover_url: Optional[str] = None
    total_pages: Optional[int] = None
    genre: Optional[str] = None
    status: str = "want"


class UpdateBookBody(BaseModel):
    status: Optional[str] = None
    current_page: Optional[int] = None
    rating: Optional[float] = None
    user_note: Optional[str] = None
    started_at: Optional[str] = None    # ISO date string
    finished_at: Optional[str] = None  # ISO date string
    total_pages: Optional[int] = None


class LogSessionBody(BaseModel):
    book_id: str
    session_date: str                   # ISO date string
    pages_read: int
    pages_start: Optional[int] = None
    pages_end: Optional[int] = None
    duration_seconds: Optional[int] = None
    notes: Optional[str] = None
    mark_finished: bool = False         # user explicitly marks book done


class SetGoalBody(BaseModel):
    year: int
    goal_books: int


class LibrarianHistoryBody(BaseModel):
    pass  # uses server-side history


class LibrarianQuizBody(BaseModel):
    fiction_nonfiction: Optional[str] = None
    intensity: Optional[str] = None
    length: Optional[str] = None
    avoid_genres: Optional[str] = None
    wildcard: Optional[str] = None


class LibrarianMoodBody(BaseModel):
    mood: str  # adventurous | cozy | ambitious | escapist | curious


# ── Helpers ───────────────────────────────────────────────────────────────────

def _serialize_book(book: ReadingBook, include_sessions: bool = False) -> dict:
    sessions_total = sum(s.pages_read for s in book.sessions) if include_sessions else None
    d = {
        "id": str(book.id),
        "title": book.title,
        "author": book.author,
        "open_library_id": book.open_library_id,
        "cover_url": book.cover_url,
        "total_pages": book.total_pages,
        "genre": book.genre,
        "status": book.status,
        "current_page": book.current_page,
        "started_at": book.started_at.isoformat() if book.started_at else None,
        "finished_at": book.finished_at.isoformat() if book.finished_at else None,
        "rating": book.rating,
        "user_note": book.user_note,
        "created_at": book.created_at.isoformat(),
    }
    if include_sessions:
        d["total_pages_read"] = sessions_total
        d["sessions"] = [_serialize_session(s) for s in sorted(book.sessions, key=lambda s: s.session_date, reverse=True)]
    return d


def _serialize_session(s: ReadingSession) -> dict:
    return {
        "id": str(s.id),
        "book_id": str(s.book_id),
        "session_date": s.session_date.isoformat(),
        "pages_start": s.pages_start,
        "pages_end": s.pages_end,
        "pages_read": s.pages_read,
        "duration_seconds": s.duration_seconds,
        "notes": s.notes,
        "created_at": s.created_at.isoformat(),
    }


def _apply_reading_xp(user, xp: int, db: Session) -> dict:
    """Apply XP to the reading skill and return gain info."""
    skill = db.query(Skill).filter(
        Skill.user_id == user.id,
        Skill.name == "reading"
    ).first()
    if not skill:
        skill = Skill(user_id=user.id, name="reading", total_xp=0)
        db.add(skill)

    old_level, _, _ = level_from_xp(skill.total_xp)
    skill.total_xp += xp
    new_level, xp_into_level, xp_needed = level_from_xp(skill.total_xp)

    return {
        "skill": "reading",
        "xp": xp,
        "new_total_xp": skill.total_xp,
        "leveled_up": new_level > old_level,
        "new_level": new_level,
        "xp_into_level": xp_into_level,
        "xp_needed": xp_needed,
        "title": get_skill_title("reading", new_level),
    }


def _check_annual_goal(user, db: Session, current_year: int) -> dict | None:
    """
    Check if the user just hit their annual books goal.
    Returns XP gain info if goal was just completed, else None.
    """
    goal = db.query(ReadingGoal).filter(
        ReadingGoal.user_id == user.id,
        ReadingGoal.year == current_year,
        ReadingGoal.xp_awarded == False,
    ).first()
    if not goal:
        return None

    books_finished = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
        func.extract("year", ReadingBook.finished_at) == current_year,
    ).count()

    if books_finished >= goal.goal_books:
        goal.xp_awarded = True
        goal.completed_at = datetime.now(timezone.utc)
        xp = BASE_XP["reading_goal_complete"]
        return _apply_reading_xp(user, xp, db)
    return None


# ── Open Library search proxy ─────────────────────────────────────────────────

@router.get("/search")
async def search_books(q: str = Query(..., min_length=1)):
    """Proxy Open Library book search. Returns title, author, cover, page count, genre."""
    try:
        resp = httpx.get(
            OPEN_LIBRARY_SEARCH,
            params={
                "q": q,
                "fields": "key,title,author_name,cover_i,number_of_pages_median,subject",
                "limit": 10,
            },
            timeout=8,
        )
        resp.raise_for_status()
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Open Library timed out")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Open Library error: {str(e)}")

    results = []
    for doc in resp.json().get("docs", []):
        cover_id = doc.get("cover_i")
        cover_url = OPEN_LIBRARY_COVER.format(cover_id=cover_id) if cover_id else None

        # Extract Open Library work ID from key (e.g. "/works/OL27448W" → "OL27448W")
        ol_key = doc.get("key", "")
        ol_id = ol_key.split("/")[-1] if ol_key else None

        # First subject as genre proxy
        subjects = doc.get("subject", [])
        genre = subjects[0] if subjects else None

        results.append({
            "open_library_id": ol_id,
            "title": doc.get("title"),
            "author": doc.get("author_name", [None])[0],
            "cover_url": cover_url,
            "total_pages": doc.get("number_of_pages_median"),
            "genre": genre,
        })

    return results


# ── Book CRUD ─────────────────────────────────────────────────────────────────

@router.get("/{clerk_id}/books")
async def get_books(
    clerk_id: str,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    q = db.query(ReadingBook).filter(ReadingBook.user_id == user.id)
    if status:
        q = q.filter(ReadingBook.status == status)

    books = q.order_by(ReadingBook.created_at.desc()).all()
    return [_serialize_book(b) for b in books]


@router.post("/{clerk_id}/books")
async def add_book(clerk_id: str, body: AddBookBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    book = ReadingBook(
        user_id=user.id,
        title=body.title,
        author=body.author,
        open_library_id=body.open_library_id,
        cover_url=body.cover_url,
        total_pages=body.total_pages,
        genre=body.genre,
        status=body.status,
        started_at=date.today() if body.status == "reading" else None,
    )
    db.add(book)
    db.commit()
    db.refresh(book)
    return _serialize_book(book)


@router.get("/{clerk_id}/books/{book_id}")
async def get_book(clerk_id: str, book_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    book = db.query(ReadingBook).filter(
        ReadingBook.id == book_id,
        ReadingBook.user_id == user.id,
    ).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    return _serialize_book(book, include_sessions=True)


@router.patch("/{clerk_id}/books/{book_id}")
async def update_book(clerk_id: str, book_id: str, body: UpdateBookBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    book = db.query(ReadingBook).filter(
        ReadingBook.id == book_id,
        ReadingBook.user_id == user.id,
    ).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    if body.status is not None:
        old_status = book.status
        book.status = body.status
        if body.status == "reading" and old_status != "reading" and not book.started_at:
            book.started_at = date.today()
        if body.status == "finished" and not book.finished_at:
            book.finished_at = date.today()
    if body.current_page is not None:
        book.current_page = body.current_page
    if body.rating is not None:
        book.rating = max(0.5, min(5.0, round(body.rating * 2) / 2))  # clamp to 0.5-5.0 half-star
    if body.user_note is not None:
        book.user_note = body.user_note
    if body.started_at is not None:
        book.started_at = date.fromisoformat(body.started_at)
    if body.finished_at is not None:
        book.finished_at = date.fromisoformat(body.finished_at)
    if body.total_pages is not None:
        book.total_pages = body.total_pages

    db.commit()
    db.refresh(book)
    return _serialize_book(book)


@router.delete("/{clerk_id}/books/{book_id}")
async def delete_book(clerk_id: str, book_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    book = db.query(ReadingBook).filter(
        ReadingBook.id == book_id,
        ReadingBook.user_id == user.id,
    ).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    db.delete(book)
    db.commit()
    return {"deleted": True}


# ── Session logging ───────────────────────────────────────────────────────────

@router.post("/{clerk_id}/sessions")
async def log_session(clerk_id: str, body: LogSessionBody, db: Session = Depends(get_db)):
    """Log a reading session, apply XP, optionally mark book finished."""
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    book = db.query(ReadingBook).filter(
        ReadingBook.id == body.book_id,
        ReadingBook.user_id == user.id,
    ).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    # Auto-set book to reading if it was on want/paused
    if book.status in ("want", "paused"):
        book.status = "reading"
        if not book.started_at:
            book.started_at = date.fromisoformat(body.session_date)

    # Update current page if provided
    if body.pages_end is not None:
        book.current_page = body.pages_end
    elif body.pages_start is not None and body.pages_read:
        book.current_page = body.pages_start + body.pages_read

    # Mark finished if requested
    finishing = body.mark_finished or (
        book.total_pages and book.current_page and book.current_page >= book.total_pages
    )
    if finishing and book.status != "finished":
        book.status = "finished"
        book.finished_at = date.fromisoformat(body.session_date)
        if book.total_pages and book.current_page:
            book.current_page = book.total_pages

    session = ReadingSession(
        user_id=user.id,
        book_id=book.id,
        session_date=date.fromisoformat(body.session_date),
        pages_start=body.pages_start,
        pages_end=body.pages_end,
        pages_read=body.pages_read,
        duration_seconds=body.duration_seconds,
        notes=body.notes,
    )
    db.add(session)

    # Compute and apply XP
    session_xp, finish_bonus = compute_reading_xp(
        pages_read=body.pages_read,
        finished_book=finishing,
        total_pages=book.total_pages,
    )
    total_xp = session_xp + finish_bonus
    xp_gain = _apply_reading_xp(user, total_xp, db)
    xp_gain["finish_bonus"] = finish_bonus

    db.commit()

    # Check annual goal after commit context
    current_year = date.fromisoformat(body.session_date).year
    goal_xp = _check_annual_goal(user, db, current_year)
    if goal_xp:
        db.commit()

    return {
        "session": _serialize_session(session),
        "book": _serialize_book(book),
        "xp_gained": xp_gain,
        "goal_xp_gained": goal_xp,
        "book_finished": finishing,
    }


@router.delete("/{clerk_id}/sessions/{session_id}")
async def delete_session(clerk_id: str, session_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    session = db.query(ReadingSession).filter(
        ReadingSession.id == session_id,
        ReadingSession.user_id == user.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    db.delete(session)
    db.commit()
    return {"deleted": True}


# ── Stats ─────────────────────────────────────────────────────────────────────

@router.get("/{clerk_id}/stats")
async def get_stats(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    today = date.today()
    current_year = today.year

    # Books finished this year
    finished_this_year = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
        func.extract("year", ReadingBook.finished_at) == current_year,
    ).all()

    # Pages this week (Mon–Sun)
    week_start = today.toordinal() - today.weekday()
    week_start_date = date.fromordinal(week_start)
    pages_this_week = db.query(func.sum(ReadingSession.pages_read)).filter(
        ReadingSession.user_id == user.id,
        ReadingSession.session_date >= week_start_date,
    ).scalar() or 0

    # All sessions for calendar (session_date → pages_read)
    all_sessions = db.query(ReadingSession).filter(
        ReadingSession.user_id == user.id,
    ).order_by(ReadingSession.session_date).all()

    # Calendar: group by date
    calendar: dict[str, int] = {}
    for s in all_sessions:
        key = s.session_date.isoformat()
        calendar[key] = calendar.get(key, 0) + s.pages_read

    # Genre breakdown (finished books)
    all_finished = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
    ).all()
    genre_counts: dict[str, int] = {}
    for b in all_finished:
        g = b.genre or "Unknown"
        genre_counts[g] = genre_counts.get(g, 0) + 1

    # Author breakdown (finished books, top 5)
    author_counts: dict[str, int] = {}
    for b in all_finished:
        a = b.author or "Unknown"
        author_counts[a] = author_counts.get(a, 0) + 1
    top_authors = sorted(author_counts.items(), key=lambda x: x[1], reverse=True)[:5]

    # Annual goal
    goal = db.query(ReadingGoal).filter(
        ReadingGoal.user_id == user.id,
        ReadingGoal.year == current_year,
    ).first()

    return {
        "books_finished_this_year": len(finished_this_year),
        "pages_this_week": pages_this_week,
        "calendar": calendar,
        "genre_breakdown": genre_counts,
        "top_authors": [{"author": a, "count": c} for a, c in top_authors],
        "annual_goal": {
            "goal_books": goal.goal_books,
            "finished": len(finished_this_year),
            "pct": round(len(finished_this_year) / goal.goal_books * 100) if goal.goal_books else 0,
            "completed_at": goal.completed_at.isoformat() if goal.completed_at else None,
            "xp_awarded": goal.xp_awarded,
        } if goal else None,
    }


# ── Annual goal ───────────────────────────────────────────────────────────────

@router.get("/{clerk_id}/goal")
async def get_goal(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    current_year = date.today().year
    goal = db.query(ReadingGoal).filter(
        ReadingGoal.user_id == user.id,
        ReadingGoal.year == current_year,
    ).first()

    if not goal:
        return None

    finished = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
        func.extract("year", ReadingBook.finished_at) == current_year,
    ).count()

    return {
        "id": str(goal.id),
        "year": goal.year,
        "goal_books": goal.goal_books,
        "finished": finished,
        "pct": round(finished / goal.goal_books * 100) if goal.goal_books else 0,
        "completed_at": goal.completed_at.isoformat() if goal.completed_at else None,
        "xp_awarded": goal.xp_awarded,
    }


@router.put("/{clerk_id}/goal")
async def set_goal(clerk_id: str, body: SetGoalBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    goal = db.query(ReadingGoal).filter(
        ReadingGoal.user_id == user.id,
        ReadingGoal.year == body.year,
    ).first()

    if goal:
        goal.goal_books = body.goal_books
        # Reset completion state if goal changed
        goal.completed_at = None
        goal.xp_awarded = False
    else:
        goal = ReadingGoal(
            user_id=user.id,
            year=body.year,
            goal_books=body.goal_books,
        )
        db.add(goal)

    db.commit()
    db.refresh(goal)

    finished = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
        func.extract("year", ReadingBook.finished_at) == body.year,
    ).count()

    return {
        "id": str(goal.id),
        "year": goal.year,
        "goal_books": goal.goal_books,
        "finished": finished,
        "pct": round(finished / goal.goal_books * 100) if goal.goal_books else 0,
    }


# ── Librarian ─────────────────────────────────────────────────────────────────

@router.post("/{clerk_id}/librarian/history")
async def librarian_by_history(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    finished = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.status == "finished",
    ).order_by(ReadingBook.finished_at.desc()).limit(20).all()

    history = [
        {"title": b.title, "author": b.author, "genre": b.genre, "rating": b.rating}
        for b in finished
    ]

    result = recommend_by_history(history)
    return result


@router.post("/{clerk_id}/librarian/quiz")
async def librarian_by_quiz(clerk_id: str, body: LibrarianQuizBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    result = recommend_by_quiz(body.dict(exclude_none=True))
    return result


@router.post("/{clerk_id}/librarian/mood")
async def librarian_by_mood(clerk_id: str, body: LibrarianMoodBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    result = recommend_by_mood(body.mood)
    return result
