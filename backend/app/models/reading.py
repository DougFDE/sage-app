import uuid
from datetime import date, datetime, timezone
from sqlalchemy import Column, String, Float, Integer, Date, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base


class ReadingBook(Base):
    """A book in the user's library (any status)."""
    __tablename__ = "reading_books"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    author = Column(String, nullable=True)
    open_library_id = Column(String, nullable=True)   # e.g. "OL27448W"
    cover_url = Column(String, nullable=True)          # cached cover image URL
    total_pages = Column(Integer, nullable=True)
    genre = Column(String, nullable=True)
    # want | reading | finished | dnf | paused
    status = Column(String, nullable=False, default="want")
    current_page = Column(Integer, nullable=True)      # tracks position within book
    started_at = Column(Date, nullable=True)
    finished_at = Column(Date, nullable=True)
    rating = Column(Float, nullable=True)              # 0.5–5.0 half-star precision
    user_note = Column(Text, nullable=True)            # one-line takeaway on finish
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
    sessions = relationship("ReadingSession", back_populates="book", cascade="all, delete-orphan")


class ReadingSession(Base):
    """One reading session logged against a book."""
    __tablename__ = "reading_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    book_id = Column(UUID(as_uuid=True), ForeignKey("reading_books.id", ondelete="CASCADE"), nullable=False)
    session_date = Column(Date, nullable=False)
    pages_start = Column(Integer, nullable=True)
    pages_end = Column(Integer, nullable=True)
    pages_read = Column(Integer, nullable=False)
    duration_seconds = Column(Integer, nullable=True)  # optional — enables pace prediction
    notes = Column(Text, nullable=True)                # quotes, reactions, ideas
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
    book = relationship("ReadingBook", back_populates="sessions")


class ReadingGoal(Base):
    """Annual books-finished goal per user."""
    __tablename__ = "reading_goals"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    year = Column(Integer, nullable=False)
    goal_books = Column(Integer, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)   # set when goal hit
    xp_awarded = Column(Boolean, nullable=False, default=False)     # prevent double-award
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
