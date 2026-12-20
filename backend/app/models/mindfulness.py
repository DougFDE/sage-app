import uuid
from datetime import date, datetime, timezone
from sqlalchemy import Column, String, Float, Integer, Date, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.dialects.postgresql import UUID, ARRAY
from sqlalchemy.orm import relationship
from app.core.database import Base


class JournalEntry(Base):
    """One journal entry per user per day. Free-write with optional prompt."""
    __tablename__ = "journal_entries"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    entry_date = Column(Date, nullable=False)
    content = Column(Text, nullable=True)
    prompt_used = Column(Text, nullable=True)       # the question SAGE asked, if any
    is_llm_enabled = Column(Boolean, nullable=False, default=False)  # user consents to AI reading
    word_count = Column(Integer, nullable=True, default=0)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    user = relationship("User")


class MoodLog(Base):
    """One mood check-in per user per day."""
    __tablename__ = "mood_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    log_date = Column(Date, nullable=False)
    score = Column(Integer, nullable=False)          # 1=Rough 2=Low 3=Okay 4=Good 5=Great
    tags = Column(ARRAY(String), nullable=True)      # ["work", "relationships", "body", "sleep"]
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")


class MindfulnessSession(Base):
    """A logged meditation or breathing session."""
    __tablename__ = "mindfulness_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    session_date = Column(Date, nullable=False)
    session_type = Column(String(20), nullable=False)       # "meditation" | "breathing"
    # meditation subtypes: body_scan, focused_attention, loving_kindness, silent, other
    # breathing subtypes: box, 478, physiological_sigh, custom
    subtype = Column(String(50), nullable=True)
    duration_seconds = Column(Integer, nullable=False)
    feeling_before = Column(Integer, nullable=True)          # 1-5
    feeling_after = Column(Integer, nullable=True)           # 1-5
    mood_delta = Column(Integer, nullable=True)              # feeling_after - feeling_before
    reflection_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")


class Affirmation(Base):
    """User-defined or AI-suggested affirmations shown at top of journal."""
    __tablename__ = "affirmations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    text = Column(Text, nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
