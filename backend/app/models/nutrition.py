import uuid
from datetime import date, datetime, timezone
from sqlalchemy import Column, String, Float, Integer, Date, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.core.database import Base


class FoodLog(Base):
    """One log entry per meal/snack logging event."""
    __tablename__ = "food_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    log_date = Column(Date, nullable=False)
    raw_input = Column(Text, nullable=True)
    source = Column(String(20), nullable=False, default="chat")  # "chat", "photo", "manual"
    sage_reply = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    items = relationship("FoodLogItem", back_populates="log", cascade="all, delete-orphan")
    user = relationship("User")


class FoodLogItem(Base):
    """Individual food item within a log entry."""
    __tablename__ = "food_log_items"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    log_id = Column(UUID(as_uuid=True), ForeignKey("food_logs.id"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    log_date = Column(Date, nullable=False)

    food_name = Column(String(255), nullable=False)
    quantity = Column(Float, nullable=True)
    unit = Column(String(50), nullable=True)

    # Core macros
    calories = Column(Float, nullable=True)
    protein_g = Column(Float, nullable=True)
    carbs_g = Column(Float, nullable=True)
    fat_g = Column(Float, nullable=True)
    fiber_g = Column(Float, nullable=True)

    # Extended macros
    sugar_g = Column(Float, nullable=True)
    sodium_mg = Column(Float, nullable=True)
    saturated_fat_g = Column(Float, nullable=True)

    # Micronutrients
    calcium_mg = Column(Float, nullable=True)
    iron_mg = Column(Float, nullable=True)
    potassium_mg = Column(Float, nullable=True)
    magnesium_mg = Column(Float, nullable=True)
    zinc_mg = Column(Float, nullable=True)
    vitamin_c_mg = Column(Float, nullable=True)
    vitamin_d_ug = Column(Float, nullable=True)
    vitamin_b12_ug = Column(Float, nullable=True)
    omega3_g = Column(Float, nullable=True)

    confidence = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    log = relationship("FoodLog", back_populates="items")
    user = relationship("User")


class DailyNutritionTarget(Base):
    """Per-user daily macro + water targets."""
    __tablename__ = "daily_nutrition_targets"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, unique=True)

    calories = Column(Integer, nullable=False, default=2000)
    protein_g = Column(Integer, nullable=False, default=150)
    carbs_g = Column(Integer, nullable=False, default=200)
    fat_g = Column(Integer, nullable=False, default=65)
    fiber_g = Column(Integer, nullable=False, default=30)
    water_ml = Column(Integer, nullable=False, default=2500)  # ~10 cups

    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    user = relationship("User")


class CustomFood(Base):
    """User-defined foods or saved meals with fixed macros."""
    __tablename__ = "custom_foods"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    name = Column(String(255), nullable=False)
    is_meal = Column(Boolean, nullable=False, default=False)

    # Per-serving nutrition (for single foods)
    quantity = Column(Float, nullable=True)
    unit = Column(String(50), nullable=True)
    calories = Column(Float, nullable=True)
    protein_g = Column(Float, nullable=True)
    carbs_g = Column(Float, nullable=True)
    fat_g = Column(Float, nullable=True)
    fiber_g = Column(Float, nullable=True)
    sugar_g = Column(Float, nullable=True)
    sodium_mg = Column(Float, nullable=True)
    saturated_fat_g = Column(Float, nullable=True)
    calcium_mg = Column(Float, nullable=True)
    iron_mg = Column(Float, nullable=True)
    potassium_mg = Column(Float, nullable=True)
    magnesium_mg = Column(Float, nullable=True)
    zinc_mg = Column(Float, nullable=True)
    vitamin_c_mg = Column(Float, nullable=True)
    vitamin_d_ug = Column(Float, nullable=True)
    vitamin_b12_ug = Column(Float, nullable=True)
    omega3_g = Column(Float, nullable=True)

    # For saved meals: list of {food_name, quantity, unit, calories, protein_g, ...}
    meal_items = Column(JSONB, nullable=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    user = relationship("User")


class WaterLog(Base):
    """Each row is one water intake event (add or remove)."""
    __tablename__ = "water_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    log_date = Column(Date, nullable=False)
    amount_ml = Column(Integer, nullable=False)          # positive = add, negative = undo
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User")
