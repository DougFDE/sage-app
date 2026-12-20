from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime, Date, Boolean
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base
import uuid
from datetime import datetime, timezone


class GymSession(Base):
    __tablename__ = "gym_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    session_date = Column(Date, nullable=False)
    notes = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    sets = relationship("GymSet", back_populates="session", cascade="all, delete-orphan")


class GymSet(Base):
    __tablename__ = "gym_sets"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("gym_sessions.id"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    exercise_name = Column(String, nullable=False)       # normalized, e.g. "bench press"
    weight_lbs = Column(Float, nullable=True)            # null = bodyweight
    reps = Column(Integer, nullable=False)
    set_number = Column(Integer, nullable=False)
    estimated_1rm = Column(Float, nullable=True)         # Epley: weight * (1 + reps/30)
    is_warmup = Column(Boolean, nullable=False, default=False)

    session = relationship("GymSession", back_populates="sets")


class PersonalRecord(Base):
    __tablename__ = "personal_records"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    exercise_name = Column(String, nullable=False)
    weight_lbs = Column(Float, nullable=True)
    reps = Column(Integer, nullable=False)
    estimated_1rm = Column(Float, nullable=True)
    achieved_at = Column(DateTime(timezone=True), nullable=False)
    superseded_at = Column(DateTime(timezone=True), nullable=True)  # set when a new PR replaces this one
