from sqlalchemy import Column, String, ForeignKey, DateTime, Boolean
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base
import uuid
from datetime import datetime, timezone


class Achievement(Base):
    """Master list of all possible achievements."""
    __tablename__ = "achievements"

    id = Column(String, primary_key=True)           # e.g. "first_workout", "sleep_week"
    title = Column(String, nullable=False)
    description = Column(String, nullable=False)    # shown when locked (vague for hidden ones)
    sage_flavor = Column(String, nullable=False)    # SAGE's message on unlock
    skill = Column(String, nullable=True)           # None = global achievement
    is_hidden = Column(Boolean, default=False)
    icon = Column(String, nullable=True)            # icon name


class UserAchievement(Base):
    """Junction table — which achievements a user has earned."""
    __tablename__ = "user_achievements"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    achievement_id = Column(String, ForeignKey("achievements.id"), nullable=False)
    earned_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="achievements")
    achievement = relationship("Achievement")
