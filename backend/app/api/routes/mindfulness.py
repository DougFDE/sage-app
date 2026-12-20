from datetime import date, datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import and_
from pydantic import BaseModel
from typing import Optional
from app.core.database import get_db
from app.models import User
from app.models.mindfulness import JournalEntry, MoodLog, MindfulnessSession, Affirmation
from app.agents.therapist_agent import (
    generate_daily_prompt,
    reframe_entry,
    generate_weekly_synthesis,
    suggest_affirmations,
)

router = APIRouter(prefix="/mindfulness", tags=["mindfulness"])

MOOD_LABELS = {1: "Rough", 2: "Low", 3: "Okay", 4: "Good", 5: "Great"}


# ── Pydantic schemas ─────────────────────────────────────────────────────────

class JournalUpsert(BaseModel):
    entry_date: Optional[str] = None       # YYYY-MM-DD, defaults to today
    content: Optional[str] = None
    prompt_used: Optional[str] = None
    is_llm_enabled: Optional[bool] = None


class MoodCreate(BaseModel):
    log_date: Optional[str] = None
    score: int                              # 1-5
    tags: Optional[list[str]] = None


class SessionCreate(BaseModel):
    session_date: Optional[str] = None
    session_type: str                       # "meditation" | "breathing"
    subtype: Optional[str] = None
    duration_seconds: int
    feeling_before: Optional[int] = None
    feeling_after: Optional[int] = None
    reflection_note: Optional[str] = None


class ReframeRequest(BaseModel):
    entry_text: str


class AffirmationCreate(BaseModel):
    text: str


# ── Helpers ──────────────────────────────────────────────────────────────────

def _get_user(clerk_id: str, db: Session) -> User:
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _parse_date(date_str: str | None) -> date:
    if date_str:
        return date.fromisoformat(date_str)
    return date.today()


def _serialize_session(s: MindfulnessSession) -> dict:
    return {
        "id": str(s.id),
        "session_date": s.session_date.isoformat(),
        "session_type": s.session_type,
        "subtype": s.subtype,
        "duration_seconds": s.duration_seconds,
        "feeling_before": s.feeling_before,
        "feeling_after": s.feeling_after,
        "mood_delta": s.mood_delta,
        "reflection_note": s.reflection_note,
        "created_at": s.created_at.isoformat(),
    }


def _serialize_journal(e: JournalEntry) -> dict:
    return {
        "id": str(e.id),
        "entry_date": e.entry_date.isoformat(),
        "content": e.content,
        "prompt_used": e.prompt_used,
        "is_llm_enabled": e.is_llm_enabled,
        "word_count": e.word_count or 0,
        "created_at": e.created_at.isoformat(),
        "updated_at": e.updated_at.isoformat(),
    }


# ── Routes ───────────────────────────────────────────────────────────────────

@router.get("/{clerk_id}/today")
def get_today(
    clerk_id: str,
    entry_date: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Return today's journal entry, mood, sessions, daily prompt, and active affirmation."""
    user = _get_user(clerk_id, db)
    target_date = _parse_date(entry_date)

    journal = db.query(JournalEntry).filter(
        and_(JournalEntry.user_id == user.id, JournalEntry.entry_date == target_date)
    ).first()

    mood = db.query(MoodLog).filter(
        and_(MoodLog.user_id == user.id, MoodLog.log_date == target_date)
    ).first()

    sessions = db.query(MindfulnessSession).filter(
        and_(MindfulnessSession.user_id == user.id, MindfulnessSession.session_date == target_date)
    ).order_by(MindfulnessSession.created_at).all()

    affirmation = db.query(Affirmation).filter(
        and_(Affirmation.user_id == user.id, Affirmation.is_active == True)
    ).order_by(Affirmation.created_at.desc()).first()

    # Build mood context for prompt generation
    seven_days_ago = target_date - timedelta(days=7)
    recent_moods = db.query(MoodLog).filter(
        and_(
            MoodLog.user_id == user.id,
            MoodLog.log_date >= seven_days_ago,
            MoodLog.log_date <= target_date,
        )
    ).all()

    context = None
    if recent_moods:
        context = {"mood_trend": [m.score for m in recent_moods]}

    # Return cached prompt if already generated today, else call Claude and cache it
    today_str = target_date.isoformat()
    if user.last_prompt_date == today_str and user.last_prompt_text:
        daily_prompt = user.last_prompt_text
    else:
        daily_prompt = generate_daily_prompt(context)
        user.last_prompt_text = daily_prompt
        user.last_prompt_date = today_str
        db.commit()

    return {
        "date": target_date.isoformat(),
        "journal": _serialize_journal(journal) if journal else None,
        "mood": {
            "id": str(mood.id),
            "score": mood.score,
            "label": MOOD_LABELS[mood.score],
            "tags": mood.tags or [],
            "log_date": mood.log_date.isoformat(),
        } if mood else None,
        "sessions": [_serialize_session(s) for s in sessions],
        "daily_prompt": daily_prompt,
        "affirmation": affirmation.text if affirmation else None,
    }


@router.get("/{clerk_id}/history")
def get_history(
    clerk_id: str,
    start: Optional[str] = None,
    end: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Return journal entries and mood logs for a date range (default: last 30 days)."""
    user = _get_user(clerk_id, db)
    end_date = _parse_date(end)
    start_date = _parse_date(start) if start else (end_date - timedelta(days=29))

    journals = db.query(JournalEntry).filter(
        and_(
            JournalEntry.user_id == user.id,
            JournalEntry.entry_date >= start_date,
            JournalEntry.entry_date <= end_date,
        )
    ).order_by(JournalEntry.entry_date.desc()).all()

    moods = db.query(MoodLog).filter(
        and_(
            MoodLog.user_id == user.id,
            MoodLog.log_date >= start_date,
            MoodLog.log_date <= end_date,
        )
    ).order_by(MoodLog.log_date.desc()).all()

    sessions = db.query(MindfulnessSession).filter(
        and_(
            MindfulnessSession.user_id == user.id,
            MindfulnessSession.session_date >= start_date,
            MindfulnessSession.session_date <= end_date,
        )
    ).order_by(MindfulnessSession.session_date.desc()).all()

    return {
        "start": start_date.isoformat(),
        "end": end_date.isoformat(),
        "journals": [_serialize_journal(j) for j in journals],
        "moods": [
            {
                "id": str(m.id),
                "log_date": m.log_date.isoformat(),
                "score": m.score,
                "label": MOOD_LABELS[m.score],
                "tags": m.tags or [],
            }
            for m in moods
        ],
        "sessions": [_serialize_session(s) for s in sessions],
    }


@router.post("/{clerk_id}/journal")
def upsert_journal(
    clerk_id: str,
    body: JournalUpsert,
    db: Session = Depends(get_db),
):
    """Create or update today's journal entry."""
    user = _get_user(clerk_id, db)
    target_date = _parse_date(body.entry_date)

    entry = db.query(JournalEntry).filter(
        and_(JournalEntry.user_id == user.id, JournalEntry.entry_date == target_date)
    ).first()

    def _word_count(text: str | None) -> int:
        if not text or not text.strip():
            return 0
        return len(text.split())

    if entry:
        if body.content is not None:
            entry.content = body.content
            entry.word_count = _word_count(body.content)
        if body.prompt_used is not None:
            entry.prompt_used = body.prompt_used
        if body.is_llm_enabled is not None:
            entry.is_llm_enabled = body.is_llm_enabled
        entry.updated_at = datetime.now(timezone.utc)
    else:
        entry = JournalEntry(
            user_id=user.id,
            entry_date=target_date,
            content=body.content,
            word_count=_word_count(body.content),
            prompt_used=body.prompt_used,
            is_llm_enabled=body.is_llm_enabled if body.is_llm_enabled is not None else False,
        )
        db.add(entry)

    db.commit()
    db.refresh(entry)
    return _serialize_journal(entry)


@router.post("/{clerk_id}/mood")
def log_mood(
    clerk_id: str,
    body: MoodCreate,
    db: Session = Depends(get_db),
):
    """Log or update mood for a date. One mood per day — overwrites if exists."""
    user = _get_user(clerk_id, db)

    if body.score < 1 or body.score > 5:
        raise HTTPException(status_code=400, detail="Score must be 1-5")

    target_date = _parse_date(body.log_date)

    existing = db.query(MoodLog).filter(
        and_(MoodLog.user_id == user.id, MoodLog.log_date == target_date)
    ).first()

    if existing:
        existing.score = body.score
        existing.tags = body.tags
    else:
        existing = MoodLog(
            user_id=user.id,
            log_date=target_date,
            score=body.score,
            tags=body.tags,
        )
        db.add(existing)

    db.commit()
    db.refresh(existing)
    return {
        "id": str(existing.id),
        "log_date": existing.log_date.isoformat(),
        "score": existing.score,
        "label": MOOD_LABELS[existing.score],
        "tags": existing.tags or [],
    }


@router.post("/{clerk_id}/session")
def log_session(
    clerk_id: str,
    body: SessionCreate,
    db: Session = Depends(get_db),
):
    """Log a meditation or breathing session."""
    user = _get_user(clerk_id, db)

    if body.session_type not in ("meditation", "breathing"):
        raise HTTPException(status_code=400, detail="session_type must be 'meditation' or 'breathing'")

    target_date = _parse_date(body.session_date)

    mood_delta = None
    if body.feeling_before is not None and body.feeling_after is not None:
        mood_delta = body.feeling_after - body.feeling_before

    session = MindfulnessSession(
        user_id=user.id,
        session_date=target_date,
        session_type=body.session_type,
        subtype=body.subtype,
        duration_seconds=body.duration_seconds,
        feeling_before=body.feeling_before,
        feeling_after=body.feeling_after,
        mood_delta=mood_delta,
        reflection_note=body.reflection_note,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.get("/{clerk_id}/week")
def get_week(
    clerk_id: str,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Return 7-day mood chart data, session counts, and cached synthesis."""
    user = _get_user(clerk_id, db)
    end = _parse_date(end_date)
    start = end - timedelta(days=6)

    moods = db.query(MoodLog).filter(
        and_(
            MoodLog.user_id == user.id,
            MoodLog.log_date >= start,
            MoodLog.log_date <= end,
        )
    ).all()

    sessions = db.query(MindfulnessSession).filter(
        and_(
            MindfulnessSession.user_id == user.id,
            MindfulnessSession.session_date >= start,
            MindfulnessSession.session_date <= end,
        )
    ).all()

    # Build day-by-day array
    days = []
    for i in range(7):
        d = start + timedelta(days=i)
        mood_for_day = next((m for m in moods if m.log_date == d), None)
        sessions_for_day = [s for s in sessions if s.session_date == d]
        days.append({
            "date": d.isoformat(),
            "day_label": d.strftime("%a"),
            "mood_score": mood_for_day.score if mood_for_day else None,
            "mood_label": MOOD_LABELS[mood_for_day.score] if mood_for_day else None,
            "session_count": len(sessions_for_day),
            "session_minutes": sum(s.duration_seconds for s in sessions_for_day) // 60,
        })

    mood_scores = [d["mood_score"] for d in days if d["mood_score"] is not None]
    total_sessions = sum(d["session_count"] for d in days)
    total_minutes = sum(d["session_minutes"] for d in days)

    # Average mood delta across sessions that have both before + after ratings
    deltas = [s.mood_delta for s in sessions if s.mood_delta is not None]
    avg_mood_delta = round(sum(deltas) / len(deltas), 1) if deltas else None

    # Return cached synthesis if it's for the same week
    cached_synthesis = None
    if user.last_synthesis_week_start == start.isoformat() and user.last_synthesis_text:
        cached_synthesis = user.last_synthesis_text

    return {
        "days": days,
        "avg_mood": round(sum(mood_scores) / len(mood_scores), 1) if mood_scores else None,
        "mood_logged_count": len(mood_scores),
        "total_sessions": total_sessions,
        "total_minutes": total_minutes,
        "avg_mood_delta": avg_mood_delta,
        "synthesis": cached_synthesis,
    }


@router.post("/{clerk_id}/synthesize")
def synthesize_week(
    clerk_id: str,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Call therapist agent to generate AI weekly synthesis. Triggered on-demand."""
    user = _get_user(clerk_id, db)
    end = _parse_date(end_date)
    start = end - timedelta(days=6)

    moods = db.query(MoodLog).filter(
        and_(
            MoodLog.user_id == user.id,
            MoodLog.log_date >= start,
            MoodLog.log_date <= end,
        )
    ).all()

    sessions = db.query(MindfulnessSession).filter(
        and_(
            MindfulnessSession.user_id == user.id,
            MindfulnessSession.session_date >= start,
            MindfulnessSession.session_date <= end,
        )
    ).all()

    # Collect LLM-enabled journal themes
    journals = db.query(JournalEntry).filter(
        and_(
            JournalEntry.user_id == user.id,
            JournalEntry.entry_date >= start,
            JournalEntry.entry_date <= end,
            JournalEntry.is_llm_enabled == True,
            JournalEntry.content != None,
        )
    ).all()

    # Build mood score array (7 slots, None if not logged)
    mood_by_date = {m.log_date: m.score for m in moods}
    mood_scores = [(mood_by_date.get(start + timedelta(days=i))) for i in range(7)]

    # Session counts per day
    session_counts = []
    for i in range(7):
        d = start + timedelta(days=i)
        session_counts.append(len([s for s in sessions if s.session_date == d]))

    # Summarize journal content for the agent (don't send raw text)
    journal_themes = None
    if journals:
        combined = " ".join([j.content for j in journals if j.content])
        if len(combined) > 50:
            journal_themes = combined[:1500]  # cap for token safety

    synthesis = generate_weekly_synthesis({
        "mood_scores": mood_scores,
        "session_counts": session_counts,
        "journal_themes": journal_themes,
    })

    # Cache on user so navigating away and back doesn't re-call Claude
    user.last_synthesis_text = synthesis
    user.last_synthesis_week_start = start.isoformat()
    db.commit()

    return {"synthesis": synthesis}


@router.post("/{clerk_id}/reframe")
def reframe(
    clerk_id: str,
    body: ReframeRequest,
    db: Session = Depends(get_db),
):
    """Apply CBT/ACT reframe to a journal entry via therapist agent."""
    _get_user(clerk_id, db)

    if not body.entry_text.strip():
        raise HTTPException(status_code=400, detail="entry_text is required")

    result = reframe_entry(body.entry_text)
    return {"reframe": result}


@router.get("/{clerk_id}/affirmations")
def get_affirmations(
    clerk_id: str,
    db: Session = Depends(get_db),
):
    user = _get_user(clerk_id, db)
    items = db.query(Affirmation).filter(
        and_(Affirmation.user_id == user.id, Affirmation.is_active == True)
    ).order_by(Affirmation.created_at.desc()).all()
    return [{"id": str(a.id), "text": a.text} for a in items]


@router.post("/{clerk_id}/affirmations")
def create_affirmation(
    clerk_id: str,
    body: AffirmationCreate,
    db: Session = Depends(get_db),
):
    user = _get_user(clerk_id, db)
    a = Affirmation(user_id=user.id, text=body.text.strip())
    db.add(a)
    db.commit()
    db.refresh(a)
    return {"id": str(a.id), "text": a.text}


@router.delete("/{clerk_id}/affirmations/{affirmation_id}")
def delete_affirmation(
    clerk_id: str,
    affirmation_id: str,
    db: Session = Depends(get_db),
):
    user = _get_user(clerk_id, db)
    a = db.query(Affirmation).filter(
        and_(Affirmation.user_id == user.id, Affirmation.id == affirmation_id)
    ).first()
    if not a:
        raise HTTPException(status_code=404, detail="Affirmation not found")
    a.is_active = False
    db.commit()
    return {"ok": True}


@router.post("/{clerk_id}/generate-affirmations")
def generate_affirmations_route(
    clerk_id: str,
    db: Session = Depends(get_db),
):
    """Ask therapist agent to suggest 5 affirmation options."""
    user = _get_user(clerk_id, db)

    # Grab recent LLM-enabled journal entries for context
    seven_days_ago = date.today() - timedelta(days=7)
    journals = db.query(JournalEntry).filter(
        and_(
            JournalEntry.user_id == user.id,
            JournalEntry.entry_date >= seven_days_ago,
            JournalEntry.is_llm_enabled == True,
            JournalEntry.content != None,
        )
    ).all()

    context = None
    if journals:
        combined = " ".join([j.content for j in journals if j.content])[:800]
        context = {"recent_themes": combined}
    elif user.goals:
        context = {"goals": user.goals}

    suggestions = suggest_affirmations(context)
    return {"suggestions": suggestions}
