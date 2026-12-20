from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.core.database import get_db
from app.models import User, Skill
from app.models.skill import SKILL_NAMES
from app.core.xp import level_from_xp, global_level
from app.core.titles import get_skill_title, get_global_title
import uuid

router = APIRouter(prefix="/users", tags=["users"])


class CreateUserBody(BaseModel):
    clerk_id: str
    name: str


@router.post("/")
# POST endpoint: create a new user from a Clerk ID and name, rejecting duplicates.
async def create_user(body: CreateUserBody, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.clerk_id == body.clerk_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="User already exists")

    user = User(clerk_id=body.clerk_id, name=body.name)
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"id": str(user.id), "clerk_id": user.clerk_id, "name": user.name}


@router.get("/{clerk_id}/profile")
async def get_profile(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    skills_data = {}
    skill_levels = []

    for skill in user.skills:
        lvl, xp_into, xp_needed = level_from_xp(skill.total_xp)
        skill_levels.append(lvl)
        skills_data[skill.name] = {
            "level": lvl,
            "total_xp": skill.total_xp,
            "xp_into_level": xp_into,
            "xp_needed": xp_needed,
            "title": get_skill_title(skill.name, lvl),
        }

    global_lvl = global_level(skill_levels)

    return {
        "id": str(user.id),
        "name": user.name,
        "onboarding_complete": user.onboarding_complete,
        "active_skills": user.active_skills,
        "global_level": global_lvl,
        "global_title": get_global_title(global_lvl),
        "skills": skills_data,
    }
