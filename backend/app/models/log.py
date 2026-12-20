from sqlalchemy import Column, String, Integer, ForeignKey, DateTime, Date, JSON
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base
import uuid
from datetime import datetime, timezone


class Log(Base):
    __tablename__ = "logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    raw_input = Column(String, nullable=False)          # what the user typed
    parsed_activities = Column(JSON, default=list)      # list of {skill, activity_type, xp, notes}
    total_xp = Column(Integer, default=0)
    sage_response = Column(String, nullable=True)       # SAGE's reply message
    log_date = Column(Date, nullable=True)              # the date the activity happened (may differ from created_at)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="logs")
