from datetime import date, datetime, timezone, timedelta, time
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import and_
from pydantic import BaseModel
from typing import Optional

from app.core.database import get_db
from app.core.xp import BASE_XP, level_from_xp
from app.core.titles import get_skill_title
from app.models import User, Skill
from app.models.sleep import SleepLog, SleepTarget

router = APIRouter(prefix="/sleep", tags=["sleep"])

WAKE_QUALITY_LABELS = {1: "Groggy", 2: "Okay", 3: "Refreshed", 4: "Energized"}


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class SleepLogCreate(BaseModel):
    sleep_date: Optional[str] = None        # YYYY-MM-DD, defaults to yesterday
    bedtime: Optional[str] = None           # ISO datetime string
    wake_time: Optional[str] = None         # ISO datetime string
    duration_minutes: int
    is_nap: bool = False
    wake_quality: Optional[int] = None      # 1–4
    notes: Optional[str] = None
    source: str = "manual"


class SleepLogUpdate(BaseModel):
    sleep_date: Optional[str] = None
    bedtime: Optional[str] = None
    wake_time: Optional[str] = None
    duration_minutes: Optional[int] = None
    is_nap: Optional[bool] = None
    wake_quality: Optional[int] = None
    notes: Optional[str] = None


class SleepTargetUpdate(BaseModel):
    target_hours: Optional[float] = None
    target_bedtime: Optional[str] = None    # "HH:MM" or null to clear


# ── Helpers ───────────────────────────────────────────────────────────────────

def _compute_streak(user_id, target_hours: float, db: Session) -> int:
    """Count consecutive nights hitting target, going backwards from the most recent logged night."""
    from sqlalchemy import func as sqlfunc
    nights = (
        db.query(SleepLog.sleep_date, sqlfunc.sum(SleepLog.duration_minutes).label("total_min"))
        .filter(SleepLog.user_id == user_id, SleepLog.is_nap == False)
        .group_by(SleepLog.sleep_date)
        .order_by(SleepLog.sleep_date.desc())
        .all()
    )
    streak = 0
    for row in nights:
        if (row.total_min / 60) >= target_hours:
            streak += 1
        else:
            break
    return streak


def _get_user(clerk_id: str, db: Session) -> User:
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _parse_date(date_str: str | None) -> date:
    if date_str:
        return date.fromisoformat(date_str)
    return date.today()


def _serialize_log(s: SleepLog) -> dict:
    return {
        "id": str(s.id),
        "sleep_date": s.sleep_date.isoformat(),
        "bedtime": s.bedtime.isoformat() if s.bedtime else None,
        "wake_time": s.wake_time.isoformat() if s.wake_time else None,
        "duration_minutes": s.duration_minutes,
        "is_nap": s.is_nap,
        "wake_quality": s.wake_quality,
        "wake_quality_label": WAKE_QUALITY_LABELS.get(s.wake_quality) if s.wake_quality else None,
        "notes": s.notes,
        "source": s.source,
        "created_at": s.created_at.isoformat(),
    }


def _apply_sleep_xp(user: User, xp: int, db: Session) -> dict:
    """Apply XP to the sleep skill and return gain info."""
    skill = db.query(Skill).filter(
        Skill.user_id == user.id,
        Skill.name == "sleep",
    ).first()
    if not skill:
        skill = Skill(user_id=user.id, name="sleep", total_xp=0)
        db.add(skill)

    old_level, _, _ = level_from_xp(skill.total_xp)
    skill.total_xp += xp
    new_level, xp_into_level, xp_needed = level_from_xp(skill.total_xp)

    return {
        "skill": "sleep",
        "xp": xp,
        "new_total_xp": skill.total_xp,
        "leveled_up": new_level > old_level,
        "new_level": new_level,
        "xp_into_level": xp_into_level,
        "xp_needed": xp_needed,
        "title": get_skill_title("sleep", new_level),
    }


def _compute_bedtime_bonus(bedtime_dt: datetime, target_time: time) -> int:
    """
    Pokemon Sleep-style bedtime bonus.
    Full window: up to 2 hours before target or 30 min after.
    Partial window: up to 3 hours before or 90 min after.
    Returns 30 (full), 15 (partial), or 0.
    """
    bedtime_minutes = bedtime_dt.hour * 60 + bedtime_dt.minute
    target_minutes = target_time.hour * 60 + target_time.minute

    # Signed diff: positive = bedtime is after target, negative = before target
    diff = bedtime_minutes - target_minutes

    # Normalise for midnight wrap (e.g. bedtime=00:30, target=23:00 → diff should be +90)
    if diff < -12 * 60:
        diff += 24 * 60
    if diff > 12 * 60:
        diff -= 24 * 60

    if -120 <= diff <= 30:
        return 30   # full bonus
    if -180 <= diff <= 90:
        return 15   # partial bonus
    return 0


def _compute_sleep_xp(
    duration_minutes: int,
    wake_quality: int | None,
    bedtime_dt: datetime | None,
    target: SleepTarget | None,
    is_nap: bool,
) -> tuple[int, dict]:
    """Returns (total_xp, breakdown dict)."""
    if is_nap:
        return 10, {"nap_log": 10}

    xp = 10
    breakdown: dict = {"log": 10}

    hours = duration_minutes / 60

    if hours >= 8:
        pts = BASE_XP["sleep_8h_plus"]
    elif hours >= 7:
        pts = BASE_XP["sleep_7_8h"]
    elif hours >= 6:
        pts = BASE_XP["sleep_6_7h"]
    else:
        pts = 0

    if pts:
        breakdown["duration"] = pts
        xp += pts

    if wake_quality == 3:
        breakdown["wake_quality"] = 10
        xp += 10
    elif wake_quality == 4:
        breakdown["wake_quality"] = 20
        xp += 20

    if bedtime_dt and target and target.target_bedtime:
        bonus = _compute_bedtime_bonus(bedtime_dt, target.target_bedtime)
        if bonus:
            breakdown["bedtime"] = bonus
            xp += bonus

    return xp, breakdown


def _infer_sleep_date(bedtime_dt: datetime | None, fallback: date) -> date:
    """
    If bedtime is between midnight (00:00) and 05:59, the sleep belongs to the
    previous calendar day — same logic every other sleep app uses.
    """
    if bedtime_dt is None:
        return fallback
    if 0 <= bedtime_dt.hour < 6:
        return bedtime_dt.date() - timedelta(days=1)
    return bedtime_dt.date()


def _generate_insight_text(
    avg_hours: float | None,
    target_hours: float,
    nights_logged: int,
    target_hit_count: int,
    best_night_label: str | None,
    best_night_hours: float | None,
    sleep_debt: float,
) -> str:
    if nights_logged == 0:
        return "No sleep logged this week yet. Log your first night to start tracking."

    parts = []

    if avg_hours is not None:
        avg_str = f"{avg_hours:.1f}"
        if avg_hours >= target_hours:
            parts.append(
                f"You averaged {avg_str} hrs/night this week — above your {target_hours:.0f}h target."
            )
        else:
            gap = round(target_hours - avg_hours, 1)
            parts.append(
                f"You averaged {avg_str} hrs/night this week, {gap}h below your {target_hours:.0f}h target."
            )

    if target_hit_count > 0 and nights_logged > 0:
        parts.append(f"You hit your goal on {target_hit_count} of {nights_logged} nights.")

    if best_night_label and best_night_hours:
        parts.append(f"Best night: {best_night_label} ({best_night_hours:.1f}h).")

    if sleep_debt >= 0.5:
        parts.append(
            f"You're about {sleep_debt:.1f}h behind for the week — one good night gets you close."
        )

    return " ".join(parts) if parts else "Keep logging to see your sleep trends."


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/{clerk_id}/log")
def log_sleep(clerk_id: str, body: SleepLogCreate, db: Session = Depends(get_db)):
    """Create a sleep log entry and award XP."""
    user = _get_user(clerk_id, db)

    if body.wake_quality is not None and body.wake_quality not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="wake_quality must be 1–4")

    # Parse datetimes
    bedtime_dt = datetime.fromisoformat(body.bedtime) if body.bedtime else None
    wake_dt = datetime.fromisoformat(body.wake_time) if body.wake_time else None

    # Resolve sleep_date
    if body.sleep_date:
        sleep_d = date.fromisoformat(body.sleep_date)
    else:
        sleep_d = _infer_sleep_date(bedtime_dt, date.today() - timedelta(days=1))

    # Fetch target for bedtime bonus calculation
    target = db.query(SleepTarget).filter(SleepTarget.user_id == user.id).first()

    # Compute XP
    total_xp, breakdown = _compute_sleep_xp(
        body.duration_minutes, body.wake_quality, bedtime_dt, target, body.is_nap
    )

    entry = SleepLog(
        user_id=user.id,
        sleep_date=sleep_d,
        bedtime=bedtime_dt,
        wake_time=wake_dt,
        duration_minutes=body.duration_minutes,
        is_nap=body.is_nap,
        wake_quality=body.wake_quality,
        notes=body.notes,
        source=body.source,
    )
    db.add(entry)
    db.flush()

    xp_result = _apply_sleep_xp(user, total_xp, db)
    db.commit()
    db.refresh(entry)

    return {
        "log": _serialize_log(entry),
        "xp_earned": total_xp,
        "xp_breakdown": breakdown,
        "xp_result": xp_result,
    }


@router.patch("/{clerk_id}/log/{log_id}")
def update_sleep_log(clerk_id: str, log_id: str, body: SleepLogUpdate, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    entry = db.query(SleepLog).filter(
        SleepLog.id == log_id, SleepLog.user_id == user.id
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Log not found")

    if body.sleep_date is not None:
        entry.sleep_date = date.fromisoformat(body.sleep_date)
    if body.bedtime is not None:
        entry.bedtime = datetime.fromisoformat(body.bedtime)
    if body.wake_time is not None:
        entry.wake_time = datetime.fromisoformat(body.wake_time)
    if body.duration_minutes is not None:
        entry.duration_minutes = body.duration_minutes
    if body.is_nap is not None:
        entry.is_nap = body.is_nap
    if body.wake_quality is not None:
        entry.wake_quality = body.wake_quality
    if body.notes is not None:
        entry.notes = body.notes

    db.commit()
    db.refresh(entry)
    return _serialize_log(entry)


@router.delete("/{clerk_id}/log/{log_id}")
def delete_sleep_log(clerk_id: str, log_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    entry = db.query(SleepLog).filter(
        SleepLog.id == log_id, SleepLog.user_id == user.id
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Log not found")
    db.delete(entry)
    db.commit()
    return {"ok": True}


@router.get("/{clerk_id}/week")
def get_week(clerk_id: str, end_date: Optional[str] = None, db: Session = Depends(get_db)):
    """
    7-day sleep summary. Returns per-night data for the bar chart.
    Naps are separated from nightly sleep.
    """
    user = _get_user(clerk_id, db)
    end = _parse_date(end_date)
    start = end - timedelta(days=6)

    logs = db.query(SleepLog).filter(
        and_(
            SleepLog.user_id == user.id,
            SleepLog.sleep_date >= start,
            SleepLog.sleep_date <= end,
        )
    ).all()

    target = db.query(SleepTarget).filter(SleepTarget.user_id == user.id).first()
    target_hours = target.target_hours if target else 8.0

    days = []
    for i in range(7):
        d = start + timedelta(days=i)
        nights = [l for l in logs if l.sleep_date == d and not l.is_nap]
        naps = [l for l in logs if l.sleep_date == d and l.is_nap]

        night_minutes = sum(n.duration_minutes for n in nights)
        nap_minutes = sum(n.duration_minutes for n in naps)
        night_hours = night_minutes / 60

        # Use the quality from the longest/most-recent night entry
        primary = max(nights, key=lambda n: n.duration_minutes) if nights else None
        wake_quality = primary.wake_quality if primary else None

        days.append({
            "date": d.isoformat(),
            "day_label": d.strftime("%a"),
            "night_minutes": night_minutes,
            "night_hours": round(night_hours, 2),
            "nap_minutes": nap_minutes,
            "wake_quality": wake_quality,
            "wake_quality_label": WAKE_QUALITY_LABELS.get(wake_quality) if wake_quality else None,
            "hit_target": night_hours >= target_hours,
            "logs": [_serialize_log(l) for l in nights + naps],
        })

    # Summary stats (only nights with data)
    logged_nights = [d for d in days if d["night_minutes"] > 0]
    avg_hours = round(sum(d["night_hours"] for d in logged_nights) / len(logged_nights), 2) if logged_nights else None
    target_hit_count = sum(1 for d in logged_nights if d["hit_target"])
    best = max(logged_nights, key=lambda d: d["night_hours"]) if logged_nights else None
    weekly_debt = max(0.0, target_hours * len(logged_nights) - sum(d["night_hours"] for d in logged_nights))

    insight = _generate_insight_text(
        avg_hours=avg_hours,
        target_hours=target_hours,
        nights_logged=len(logged_nights),
        target_hit_count=target_hit_count,
        best_night_label=best["day_label"] if best else None,
        best_night_hours=best["night_hours"] if best else None,
        sleep_debt=weekly_debt,
    )

    streak = _compute_streak(user.id, target_hours, db)

    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "days": days,
        "avg_hours": avg_hours,
        "target_hours": target_hours,
        "target_hit_count": target_hit_count,
        "nights_logged": len(logged_nights),
        "sleep_debt_hours": round(weekly_debt, 1),
        "streak": streak,
        "insight": insight,
    }


@router.get("/{clerk_id}/month")
def get_month(clerk_id: str, year: Optional[int] = None, month: Optional[int] = None, db: Session = Depends(get_db)):
    """Monthly calendar view — one cell per day with sleep summary."""
    user = _get_user(clerk_id, db)
    today = date.today()
    y = year or today.year
    m = month or today.month

    # First and last day of the month
    first_day = date(y, m, 1)
    if m == 12:
        last_day = date(y + 1, 1, 1) - timedelta(days=1)
    else:
        last_day = date(y, m + 1, 1) - timedelta(days=1)

    target = db.query(SleepTarget).filter(SleepTarget.user_id == user.id).first()
    target_hours = target.target_hours if target else 8.0

    logs = db.query(SleepLog).filter(
        and_(
            SleepLog.user_id == user.id,
            SleepLog.sleep_date >= first_day,
            SleepLog.sleep_date <= last_day,
        )
    ).all()

    calendar_days = []
    current = first_day
    while current <= last_day:
        nights = [l for l in logs if l.sleep_date == current and not l.is_nap]
        naps = [l for l in logs if l.sleep_date == current and l.is_nap]
        night_hours = sum(n.duration_minutes for n in nights) / 60
        primary = max(nights, key=lambda n: n.duration_minutes) if nights else None
        calendar_days.append({
            "date": current.isoformat(),
            "night_hours": round(night_hours, 2),
            "has_data": len(nights) > 0,
            "has_nap": len(naps) > 0,
            "wake_quality": primary.wake_quality if primary else None,
            "hit_target": night_hours >= target_hours,
        })
        current += timedelta(days=1)

    return {
        "year": y,
        "month": m,
        "target_hours": target_hours,
        "days": calendar_days,
        "first_weekday": first_day.weekday(),  # 0=Mon, 6=Sun
    }


@router.get("/{clerk_id}/target")
def get_target(clerk_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    t = db.query(SleepTarget).filter(SleepTarget.user_id == user.id).first()
    if not t:
        return {"target_hours": 8.0, "target_bedtime": None}
    return {
        "target_hours": t.target_hours,
        "target_bedtime": t.target_bedtime.strftime("%H:%M") if t.target_bedtime else None,
    }


@router.put("/{clerk_id}/target")
def set_target(clerk_id: str, body: SleepTargetUpdate, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    t = db.query(SleepTarget).filter(SleepTarget.user_id == user.id).first()

    bedtime_val: time | None = None
    if body.target_bedtime:
        h, mi = body.target_bedtime.split(":")
        bedtime_val = time(int(h), int(mi))

    if t:
        if body.target_hours is not None:
            t.target_hours = body.target_hours
        if body.target_bedtime is not None:
            t.target_bedtime = bedtime_val
        t.updated_at = datetime.now(timezone.utc)
    else:
        t = SleepTarget(
            user_id=user.id,
            target_hours=body.target_hours if body.target_hours is not None else 8.0,
            target_bedtime=bedtime_val,
        )
        db.add(t)

    db.commit()
    db.refresh(t)
    return {
        "target_hours": t.target_hours,
        "target_bedtime": t.target_bedtime.strftime("%H:%M") if t.target_bedtime else None,
    }
