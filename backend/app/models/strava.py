from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base
import uuid
from datetime import datetime, timezone


class StravaActivity(Base):
    __tablename__ = "strava_activities"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    strava_id = Column(String, unique=True, nullable=False)
    name = Column(String, nullable=True)                    # activity name from Strava
    distance_meters = Column(Float, nullable=False)
    moving_time_seconds = Column(Integer, nullable=False)
    elapsed_time_seconds = Column(Integer, nullable=False)
    avg_speed_mps = Column(Float, nullable=True)            # meters per second
    total_elevation_gain = Column(Float, nullable=True)     # meters
    start_date = Column(DateTime(timezone=True), nullable=False)
    location_city = Column(String, nullable=True)
    location_country = Column(String, nullable=True)
    map_polyline = Column(String, nullable=True)
    synced_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
