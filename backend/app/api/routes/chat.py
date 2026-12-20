from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Any
from datetime import datetime, timezone, date
from app.core.database import get_db
from app.models import User, Skill, Log, Quest, QuestStatus
from app.agents.log_processor import parse_log, parse_bulk_log
from app.agents.gym_agent import is_gym_log, parse_gym_session, epley_1rm
from app.agents.nutrition_agent import is_nutrition_log, parse_nutrition_text
from app.agents.reading_agent import is_reading_log, parse_reading_session, compute_reading_xp
from app.models.reading import ReadingBook, ReadingSession
from app.models.gym import GymSession, GymSet, PersonalRecord
from app.models.nutrition import FoodLog, FoodLogItem
from app.core.xp import level_from_xp, global_level
from app.core.titles import get_skill_title
from app.models.quest import QuestType

router = APIRouter(prefix="/chat", tags=["chat"])

CONFIDENCE_THRESHOLD = 0.75


class ChatMessage(BaseModel):
    user_id: str
    message: str
    log_date: str | None = None     # ISO date string e.g. "2026-04-12", defaults to today


class ConfirmMessage(BaseModel):
    user_id: str
    pending_parse: dict[str, Any]   # activities/total_xp/sage_reply from the pending parse
    log_date: str | None = None


class BulkLogMessage(BaseModel):
    user_id: str
    message: str                    # free-text weekly dump


class ChatResponse(BaseModel):
    sage_reply: str
    xp_gained: list[dict]
    quests_updated: list[dict]
    new_achievements: list[str]
    needs_clarification: bool = False
    pending_parse: dict | None = None
    nutrition_logged: bool = False
    nutrition_items: list[dict] | None = None


class BulkLogResponse(BaseModel):
    sage_reply: str
    days_logged: list[dict]         # [{date, day_label, xp_gained, quests_updated}]
    total_xp: int


# Parse an ISO date string into a UTC datetime at noon (avoids DST/timezone edge cases at midnight); falls back to now() on missing or invalid input.
def _parse_log_date(log_date: str | None) -> datetime:
    if log_date:
        try:
            d = date.fromisoformat(log_date)
            return datetime(d.year, d.month, d.day, 12, 0, 0, tzinfo=timezone.utc)
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def _build_user_context(user, db: Session) -> dict:
    active_quests = db.query(Quest).filter(
        Quest.user_id == user.id,
        Quest.status == QuestStatus.active
    ).all()
    quests_summary = "; ".join(
        [f"{q.title} ({q.skill}, {int(q.progress * 100)}% done)" for q in active_quests[:5]]
    )
    return {
        "name": user.name,
        "active_skills": user.active_skills or [],
        "active_quests_summary": quests_summary or "none",
    }


def _apply_xp(user, parsed: dict, db: Session) -> list[dict]:
    xp_gained = []
    for activity in parsed.get("activities", []):
        skill_name = activity.get("skill")
        xp = activity.get("xp", 0) + activity.get("bonus_xp", 0)
        if not skill_name or xp <= 0:
            continue

        skill = db.query(Skill).filter(
            Skill.user_id == user.id,
            Skill.name == skill_name
        ).first()

        if not skill:
            skill = Skill(user_id=user.id, name=skill_name, total_xp=0)
            db.add(skill)

        old_level, _, _ = level_from_xp(skill.total_xp)
        skill.total_xp += xp
        new_level, xp_into_level, xp_needed = level_from_xp(skill.total_xp)

        xp_gained.append({
            "skill": skill_name,
            "xp": xp,
            "new_total_xp": skill.total_xp,
            "leveled_up": new_level > old_level,
            "new_level": new_level,
            "xp_into_level": xp_into_level,
            "xp_needed": xp_needed,
            "title": get_skill_title(skill_name, new_level),
        })

    return xp_gained


def _save_gym_session(user, raw_input: str, log_datetime: datetime, db: Session) -> list[str]:
    """
    If the message looks like a gym session, parse and save it.
    Returns list of new PR exercise names (for XP bonuses / SAGE callouts).
    """
    if not is_gym_log(raw_input):
        return []

    parsed = parse_gym_session(raw_input)
    if not parsed.get("is_gym_session") or not parsed.get("exercises"):
        return []

    session = GymSession(
        user_id=user.id,
        session_date=log_datetime.date(),
    )
    db.add(session)
    db.flush()  # get session.id without committing

    new_prs = []
    for exercise in parsed["exercises"]:
        name = exercise["name"].lower().strip()
        for i, s in enumerate(exercise.get("sets", []), start=1):
            weight = s.get("weight_lbs")
            reps = s.get("reps", 0)
            e1rm = epley_1rm(weight, reps) if weight and reps else None

            db.add(GymSet(
                session_id=session.id,
                user_id=user.id,
                exercise_name=name,
                weight_lbs=weight,
                reps=reps,
                set_number=i,
                estimated_1rm=e1rm,
            ))

        # PR detection — check best e1rm for this exercise in this session
        session_sets = [s for s in exercise.get("sets", []) if s.get("weight_lbs") and s.get("reps")]
        if not session_sets:
            continue

        best_e1rm = max(
            epley_1rm(s["weight_lbs"], s["reps"]) for s in session_sets
        )
        best_set = max(session_sets, key=lambda s: epley_1rm(s["weight_lbs"], s["reps"]))

        existing_pr = db.query(PersonalRecord).filter(
            PersonalRecord.user_id == user.id,
            PersonalRecord.exercise_name == name,
        ).first()

        if not existing_pr or best_e1rm > (existing_pr.estimated_1rm or 0):
            if existing_pr:
                existing_pr.superseded_at = datetime.now(timezone.utc)
            db.add(PersonalRecord(
                user_id=user.id,
                exercise_name=name,
                weight_lbs=best_set["weight_lbs"],
                reps=best_set["reps"],
                estimated_1rm=best_e1rm,
                achieved_at=log_datetime,
            ))
            new_prs.append(name)

    return new_prs


def _save_nutrition_log(user, raw_input: str, log_datetime: datetime, db: Session) -> list[dict]:
    """
    If the message looks like food, parse it and save FoodLog + FoodLogItems.
    Returns list of serialized food items (empty if not a food message).
    """
    if not is_nutrition_log(raw_input):
        return []

    parsed = parse_nutrition_text(raw_input)
    if not parsed.get("is_nutrition_log") or not parsed.get("items"):
        return []

    log_date = log_datetime.date()
    food_log = FoodLog(
        user_id=user.id,
        log_date=log_date,
        raw_input=raw_input,
        source="chat",
        sage_reply=parsed.get("sage_reply", ""),
    )
    db.add(food_log)
    db.flush()

    saved = []
    for item_data in parsed["items"]:
        item = FoodLogItem(
            log_id=food_log.id,
            user_id=user.id,
            log_date=log_date,
            food_name=item_data.get("food_name", "unknown"),
            quantity=item_data.get("quantity"),
            unit=item_data.get("unit"),
            calories=item_data.get("calories"),
            protein_g=item_data.get("protein_g"),
            carbs_g=item_data.get("carbs_g"),
            fat_g=item_data.get("fat_g"),
            fiber_g=item_data.get("fiber_g"),
            sugar_g=item_data.get("sugar_g"),
            sodium_mg=item_data.get("sodium_mg"),
            saturated_fat_g=item_data.get("saturated_fat_g"),
            calcium_mg=item_data.get("calcium_mg"),
            iron_mg=item_data.get("iron_mg"),
            potassium_mg=item_data.get("potassium_mg"),
            magnesium_mg=item_data.get("magnesium_mg"),
            zinc_mg=item_data.get("zinc_mg"),
            vitamin_c_mg=item_data.get("vitamin_c_mg"),
            vitamin_d_ug=item_data.get("vitamin_d_ug"),
            vitamin_b12_ug=item_data.get("vitamin_b12_ug"),
            omega3_g=item_data.get("omega3_g"),
            confidence=item_data.get("confidence"),
        )
        db.add(item)
        saved.append({
            "food_name": item.food_name,
            "quantity": item.quantity,
            "unit": item.unit,
            "calories": item.calories,
            "protein_g": item.protein_g,
            "carbs_g": item.carbs_g,
            "fat_g": item.fat_g,
            "fiber_g": item.fiber_g,
        })

    return saved


def _save_reading_session(user, raw_input: str, log_datetime: datetime, db: Session) -> None:
    """
    If the message looks like a reading log, parse and save the session.
    Auto-creates the book if it doesn't exist yet.
    XP is handled by the log_processor estimate — this just saves the structured data.
    """
    if not is_reading_log(raw_input):
        return

    parsed = parse_reading_session(raw_input)
    if not parsed.get("is_reading_session") or not parsed.get("book_title"):
        return

    title = parsed["book_title"].strip()
    pages_read = parsed.get("pages_read")
    if not pages_read:
        return  # no page count — nothing to store

    # Find or create the book
    book = db.query(ReadingBook).filter(
        ReadingBook.user_id == user.id,
        ReadingBook.title.ilike(title),
    ).first()

    if not book:
        book = ReadingBook(
            user_id=user.id,
            title=title,
            author=parsed.get("author"),
            status="reading",
            started_at=log_datetime.date(),
        )
        db.add(book)
        db.flush()

    # Update current page and status
    if book.status in ("want", "paused"):
        book.status = "reading"
        if not book.started_at:
            book.started_at = log_datetime.date()

    current_page = parsed.get("current_page")
    if current_page:
        book.current_page = current_page
    elif book.current_page and pages_read:
        book.current_page = book.current_page + pages_read

    if parsed.get("finished_book") and book.status != "finished":
        book.status = "finished"
        book.finished_at = log_datetime.date()

    db.add(ReadingSession(
        user_id=user.id,
        book_id=book.id,
        session_date=log_datetime.date(),
        pages_read=pages_read,
        duration_seconds=parsed.get("duration_seconds"),
        notes=parsed.get("notes"),
    ))


def _update_quest_progress(user, xp_gained: list[dict], db: Session) -> list[dict]:
    quests_updated = []

    for gain in xp_gained:
        skill_name = gain["skill"]
        xp_earned = gain["xp"]

        active_quests = db.query(Quest).filter(
            Quest.user_id == user.id,
            Quest.skill == skill_name,
            Quest.status == QuestStatus.active,
        ).all()

        for quest in active_quests:
            completed = False

            if quest.quest_type == QuestType.boss:
                if quest.current_hp is not None:
                    quest.current_hp = max(0, quest.current_hp - xp_earned)
                    quest.progress = 1.0 - (quest.current_hp / quest.max_hp) if quest.max_hp else 0.0
                    if quest.current_hp <= 0:
                        completed = True
            else:
                increment = xp_earned / quest.xp_reward if quest.xp_reward else 0
                quest.progress = min(1.0, quest.progress + increment)
                if quest.progress >= 1.0:
                    completed = True

            if completed:
                from app.models.quest import QuestStatus as QS
                quest.status = QS.completed
                quest.completed_at = datetime.now(timezone.utc)
                reward_skill = db.query(Skill).filter(
                    Skill.user_id == user.id,
                    Skill.name == skill_name
                ).first()
                if reward_skill:
                    reward_skill.total_xp += quest.xp_reward

            quests_updated.append({
                "quest_id": str(quest.id),
                "title": quest.title,
                "skill": quest.skill,
                "progress": quest.progress,
                "completed": completed,
                "boss_name": quest.boss_name,
                "current_hp": quest.current_hp,
                "max_hp": quest.max_hp,
            })

    return quests_updated


@router.post("/log", response_model=ChatResponse)
async def log_activity(body: ChatMessage, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == body.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user_context = _build_user_context(user, db)
    parsed = parse_log(body.message, user_context)
    confidence = parsed.get("confidence", 1.0)
    log_datetime = _parse_log_date(body.log_date)

    if confidence < CONFIDENCE_THRESHOLD:
        return ChatResponse(
            sage_reply=parsed.get("clarifying_question") or parsed.get("sage_reply", ""),
            xp_gained=[],
            quests_updated=[],
            new_achievements=[],
            needs_clarification=True,
            pending_parse={
                "activities": parsed.get("activities", []),
                "total_xp": parsed.get("total_xp", 0),
                "sage_reply": parsed.get("sage_reply", ""),
                "log_date": body.log_date,
            },
        )

    log = Log(
        user_id=user.id,
        raw_input=body.message,
        parsed_activities=parsed.get("activities", []),
        total_xp=parsed.get("total_xp", 0),
        sage_response=parsed.get("sage_reply", ""),
        log_date=log_datetime.date(),
        created_at=log_datetime,
    )
    db.add(log)

    xp_gained = _apply_xp(user, parsed, db)
    quests_updated = _update_quest_progress(user, xp_gained, db)
    _save_gym_session(user, body.message, log_datetime, db)
    nutrition_items = _save_nutrition_log(user, body.message, log_datetime, db)
    _save_reading_session(user, body.message, log_datetime, db)

    db.commit()
    return ChatResponse(
        sage_reply=parsed.get("sage_reply", ""),
        xp_gained=xp_gained,
        quests_updated=quests_updated,
        new_achievements=[],
        nutrition_logged=len(nutrition_items) > 0,
        nutrition_items=nutrition_items if nutrition_items else None,
    )


@router.post("/confirm", response_model=ChatResponse)
async def confirm_log(body: ConfirmMessage, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == body.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    parsed = body.pending_parse
    log_date = body.log_date or parsed.get("log_date")
    log_datetime = _parse_log_date(log_date)

    log = Log(
        user_id=user.id,
        raw_input="[confirmed]",
        parsed_activities=parsed.get("activities", []),
        total_xp=parsed.get("total_xp", 0),
        sage_response=parsed.get("sage_reply", ""),
        log_date=log_datetime.date(),
        created_at=log_datetime,
    )
    db.add(log)

    xp_gained = _apply_xp(user, parsed, db)
    quests_updated = _update_quest_progress(user, xp_gained, db)

    db.commit()
    return ChatResponse(
        sage_reply=parsed.get("sage_reply", ""),
        xp_gained=xp_gained,
        quests_updated=quests_updated,
        new_achievements=[],
    )


@router.post("/bulk-log", response_model=BulkLogResponse)
async def bulk_log(body: BulkLogMessage, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == body.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    today_iso = datetime.now(timezone.utc).date().isoformat()
    user_context = _build_user_context(user, db)

    parsed = parse_bulk_log(body.message, user_context, today_iso)

    days_result = []
    total_xp_all = 0

    for day_entry in parsed.get("days", []):
        log_datetime = _parse_log_date(day_entry.get("date"))

        log = Log(
            user_id=user.id,
            raw_input=f"[bulk: {day_entry.get('day_label', day_entry.get('date', ''))}]",
            parsed_activities=day_entry.get("activities", []),
            total_xp=day_entry.get("total_xp", 0),
            sage_response="",
            log_date=log_datetime.date(),
            created_at=log_datetime,
        )
        db.add(log)

        xp_gained = _apply_xp(user, day_entry, db)
        quests_updated = _update_quest_progress(user, xp_gained, db)

        day_total = sum(g["xp"] for g in xp_gained)
        total_xp_all += day_total

        days_result.append({
            "date": day_entry.get("date"),
            "day_label": day_entry.get("day_label", day_entry.get("date", "")),
            "xp_gained": xp_gained,
            "quests_updated": [q for q in quests_updated if q["progress"] > 0 or q["completed"]],
        })

    db.commit()

    return BulkLogResponse(
        sage_reply=parsed.get("sage_reply", ""),
        days_logged=days_result,
        total_xp=total_xp_all,
    )
