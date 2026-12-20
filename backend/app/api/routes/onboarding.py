from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.core.database import get_db
from app.models import User, Skill, Quest
from app.models.quest import QuestType
from app.agents.onboarding import run_onboarding_turn
from app.agents.quest_generator import generate_boss_fight
import json

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


class OnboardingTurn(BaseModel):
    clerk_id: str
    history: list[dict]     # [{"role": "user"|"assistant", "content": str}]


class OnboardingResponse(BaseModel):
    message: str
    done: bool
    character: dict | None = None


@router.post("/turn", response_model=OnboardingResponse)
async def onboarding_turn(body: OnboardingTurn, db: Session = Depends(get_db)):
    response_text = run_onboarding_turn(body.history)

    # Check if onboarding is complete (agent returns JSON with done:true)
    try:
        data = json.loads(response_text)
        if data.get("done"):
            character = data["character"]

            # Upsert user
            user = db.query(User).filter(User.clerk_id == body.clerk_id).first()
            if not user:
                user = User(clerk_id=body.clerk_id, name=character["name"])
                db.add(user)

            user.name = character["name"]
            user.active_skills = character["active_skills"]
            user.weak_spot = character.get("weak_spot")
            user.schedule_notes = character.get("schedule_notes")
            user.goals = character.get("goals", [])
            user.onboarding_complete = True

            # Create skills
            for skill_name in character["active_skills"]:
                existing = db.query(Skill).filter(
                    Skill.user_id == user.id,
                    Skill.name == skill_name
                ).first()
                if not existing:
                    db.add(Skill(user_id=user.id, name=skill_name, total_xp=0))

            # Create boss fights
            for boss_data in character.get("boss_fights", []):
                boss = generate_boss_fight(
                    goal=boss_data["goal"],
                    skill=boss_data["skill"],
                    user_name=character["name"],
                )
                quest = Quest(
                    user_id=user.id,
                    title=boss.get("title", boss_data["goal"]),
                    description=boss.get("description", ""),
                    skill=boss_data["skill"],
                    quest_type=QuestType.boss,
                    xp_reward=boss.get("xp_reward", 1000),
                    boss_name=boss.get("boss_name", ""),
                    max_hp=boss.get("max_hp", 100),
                    current_hp=boss.get("max_hp", 100),
                    progress=0.0,
                )
                db.add(quest)

            db.commit()

            return OnboardingResponse(
                message=character.get("sage_intro_message", "Welcome. Let's get to work."),
                done=True,
                character=character,
            )
    except (json.JSONDecodeError, KeyError):
        pass

    return OnboardingResponse(message=response_text, done=False)
