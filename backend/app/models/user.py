from sqlalchemy import Column, String, DateTime, Boolean, JSON
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base
import uuid
from datetime import datetime, timezone


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    clerk_id = Column(String, unique=True, nullable=False)  # Clerk auth ID
    name = Column(String, nullable=False)
    active_skills = Column(JSON, default=list)             # list of enabled skill names
    goals = Column(JSON, default=list)                     # list of goal strings from onboarding
    weak_spot = Column(String, nullable=True)              # habit that never sticks
    schedule_notes = Column(String, nullable=True)         # free text from onboarding
    onboarding_complete = Column(Boolean, default=False)
    timezone = Column(String, nullable=True, default="America/New_York")
    units_preference = Column(String, nullable=True, default="lbs")  # "lbs" | "kg"
    # Daily prompt cache — avoids calling Claude on every page load
    last_prompt_text = Column(String, nullable=True)
    last_prompt_date = Column(String, nullable=True)       # ISO date string
    # Weekly synthesis cache
    last_synthesis_text = Column(String, nullable=True)
    last_synthesis_week_start = Column(String, nullable=True)  # ISO date string
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    skills = relationship("Skill", back_populates="user", cascade="all, delete-orphan")
    quests = relationship("Quest", back_populates="user", cascade="all, delete-orphan")
    logs = relationship("Log", back_populates="user", cascade="all, delete-orphan")
    achievements = relationship("UserAchievement", back_populates="user", cascade="all, delete-orphan")
