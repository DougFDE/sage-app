from sqlalchemy import Column, String, Integer, ForeignKey, DateTime, Boolean, Enum, Float
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base
import uuid
import enum
from datetime import datetime, timezone


class QuestType(str, enum.Enum):
    weekly = "weekly"
    side = "side"
    boss = "boss"


class QuestStatus(str, enum.Enum):
    active = "active"
    completed = "completed"
    expired = "expired"


class Quest(Base):
    __tablename__ = "quests"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(String, nullable=True)
    skill = Column(String, nullable=False)          # which skill this quest belongs to
    quest_type = Column(Enum(QuestType), nullable=False)
    status = Column(Enum(QuestStatus), default=QuestStatus.active)
    xp_reward = Column(Integer, nullable=False)
    progress = Column(Float, default=0.0)           # 0.0 to 1.0
    target = Column(String, nullable=True)          # e.g. "3 workouts" — human readable goal
    # Boss fight fields
    max_hp = Column(Integer, nullable=True)         # boss total HP
    current_hp = Column(Integer, nullable=True)     # boss current HP
    boss_name = Column(String, nullable=True)       # e.g. "The Cloud Labyrinth"
    # Timestamps
    week_start = Column(DateTime(timezone=True), nullable=True)   # for weekly quests
    expires_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="quests")
