import uuid
from datetime import date, datetime, timezone, time
from sqlalchemy import Column, String, Float, Integer, Date, DateTime, ForeignKey, Text, Boolean, Time
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base


class SleepLog(Base):
    """One sleep event — either a full night or a nap."""
    __tablename__ = "sleep_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    # The calendar date this sleep "belongs to":
    # - If bedtime is between midnight and 5:59am, sleep_date = bedtime.date() - 1 day
    # - Otherwise sleep_date = bedtime.date()
    # This ensures Friday night (even if you went to bed at 1am Saturday) counts as Friday.
    sleep_date = Column(Date, nullable=False)

    bedtime = Column(DateTime(timezone=True), nullable=True)   # nullable: user may log just hours
    wake_time = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, nullable=False)          # always stored explicitly

    is_nap = Column(Boolean, nullable=False, default=False)

    # 1=Groggy, 2=Okay, 3=Refreshed, 4=Energized
    wake_quality = Column(Integer, nullable=True)

    notes = Column(Text, nullable=True)
    source = Column(String, nullable=False, default="manual")   # "manual" | "chat"

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")


class SleepTarget(Base):
    """Per-user sleep goals. One row per user (upsert on save)."""
    __tablename__ = "sleep_targets"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, unique=True)

    target_hours = Column(Float, nullable=False, default=8.0)
    target_bedtime = Column(Time, nullable=True)   # e.g. time(23, 0) = 11pm

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
