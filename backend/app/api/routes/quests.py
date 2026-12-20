from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models import User, Quest
from app.models.quest import QuestStatus, QuestType
from app.agents.quest_generator import generate_weekly_quests
from app.models import Log
from datetime import datetime, timezone, timedelta

router = APIRouter(prefix="/quests", tags=["quests"])


@router.get("/{clerk_id}")
# Return all active quests for the user identified by clerk_id, shaped for the frontend QuestCard (id, title, xp, progress, boss fields if applicable).
async def get_quests(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    quests = db.query(Quest).filter(
        Quest.user_id == user.id,
        Quest.status == QuestStatus.active,
    ).all()

    return [
        {
            "id": str(q.id),
            "title": q.title,
            "description": q.description,
            "skill": q.skill,
            "quest_type": q.quest_type,
            "xp_reward": q.xp_reward,
            "progress": q.progress,
            "target": q.target,
            "boss_name": q.boss_name,
            "max_hp": q.max_hp,
            "current_hp": q.current_hp,
        }
        for q in quests
    ]


@router.post("/{clerk_id}/generate-weekly")
async def generate_weekly(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Fetch recent logs for context
    two_weeks_ago = datetime.now(timezone.utc) - timedelta(weeks=2)
    recent_logs = db.query(Log).filter(
        Log.user_id == user.id,
        Log.created_at >= two_weeks_ago,
    ).all()

    logs_data = [
        {"parsed_activities": log.parsed_activities, "created_at": log.created_at.isoformat()}
        for log in recent_logs
    ]

    user_profile = {
        "name": user.name,
        "active_skills": user.active_skills or [],
        "goals": user.goals or [],
        "weak_spot": user.weak_spot,
    }

    generated = generate_weekly_quests(user_profile, logs_data)

    week_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0)

    created = []
    for q_data in generated:
        quest = Quest(
            user_id=user.id,
            title=q_data["title"],
            description=q_data.get("description", ""),
            skill=q_data["skill"],
            quest_type=QuestType.weekly,
            xp_reward=q_data["xp_reward"],
            target=q_data.get("target", ""),
            progress=0.0,
            week_start=week_start,
        )
        db.add(quest)
        created.append(q_data["title"])

    db.commit()
    return {"created": created}
