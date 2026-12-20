import httpx
from datetime import date, datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from app.core.database import get_db
from app.models import User
from app.models.nutrition import FoodLog, FoodLogItem, DailyNutritionTarget, WaterLog, CustomFood
from app.agents.nutrition_agent import parse_nutrition_text, parse_nutrition_image
from app.core.config import settings

USDA_SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"

# USDA nutrient IDs we care about
NUTRIENT_MAP = {
    1008: "calories",
    1003: "protein_g",
    1005: "carbs_g",
    1004: "fat_g",
    1079: "fiber_g",
    2000: "sugar_g",
    1093: "sodium_mg",
    1258: "saturated_fat_g",
    1087: "calcium_mg",
    1089: "iron_mg",
    1092: "potassium_mg",
    1090: "magnesium_mg",
    1095: "zinc_mg",
    1162: "vitamin_c_mg",
    1114: "vitamin_d_ug",
    1178: "vitamin_b12_ug",
    1404: "omega3_g",
}

router = APIRouter(prefix="/nutrition", tags=["nutrition"])

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}


# ── Pydantic schemas ────────────────────────────────────────────────────────

class TargetUpdate(BaseModel):
    calories: Optional[int] = None
    protein_g: Optional[int] = None
    carbs_g: Optional[int] = None
    fat_g: Optional[int] = None
    fiber_g: Optional[int] = None
    water_ml: Optional[int] = None


class TextLogRequest(BaseModel):
    text: str
    log_date: Optional[str] = None


class ItemPatch(BaseModel):
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    fiber_g: Optional[float] = None
    sugar_g: Optional[float] = None
    sodium_mg: Optional[float] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    food_name: Optional[str] = None


class WaterAdd(BaseModel):
    amount_ml: int  # positive to add, negative to undo
    log_date: Optional[str] = None


class DirectItemData(BaseModel):
    food_name: str
    quantity: Optional[float] = None
    unit: Optional[str] = None
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    fiber_g: Optional[float] = None
    sugar_g: Optional[float] = None
    sodium_mg: Optional[float] = None
    saturated_fat_g: Optional[float] = None
    calcium_mg: Optional[float] = None
    iron_mg: Optional[float] = None
    potassium_mg: Optional[float] = None
    magnesium_mg: Optional[float] = None
    zinc_mg: Optional[float] = None
    vitamin_c_mg: Optional[float] = None
    vitamin_d_ug: Optional[float] = None
    vitamin_b12_ug: Optional[float] = None
    omega3_g: Optional[float] = None
    confidence: Optional[float] = None


class DirectLogRequest(BaseModel):
    items: list[DirectItemData]
    log_date: Optional[str] = None


class CopyDayRequest(BaseModel):
    from_date: str   # ISO date to copy from
    to_date: str     # ISO date to copy to


class CustomFoodBody(BaseModel):
    name: str
    is_meal: bool = False
    quantity: Optional[float] = None
    unit: Optional[str] = None
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    fiber_g: Optional[float] = None
    sugar_g: Optional[float] = None
    sodium_mg: Optional[float] = None
    saturated_fat_g: Optional[float] = None
    calcium_mg: Optional[float] = None
    iron_mg: Optional[float] = None
    potassium_mg: Optional[float] = None
    magnesium_mg: Optional[float] = None
    zinc_mg: Optional[float] = None
    vitamin_c_mg: Optional[float] = None
    vitamin_d_ug: Optional[float] = None
    vitamin_b12_ug: Optional[float] = None
    omega3_g: Optional[float] = None
    meal_items: Optional[list] = None


# ── Helpers ─────────────────────────────────────────────────────────────────

def _get_user(clerk_id: str, db: Session) -> User:
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _parse_date(date_str: Optional[str]) -> date:
    if date_str:
        return datetime.fromisoformat(date_str).date()
    return date.today()


def _get_or_create_target(user: User, db: Session) -> DailyNutritionTarget:
    target = db.query(DailyNutritionTarget).filter(
        DailyNutritionTarget.user_id == user.id
    ).first()
    if not target:
        target = DailyNutritionTarget(user_id=user.id)
        db.add(target)
        db.flush()
    return target


def _serialize_item(item: FoodLogItem) -> dict:
    return {
        "id": str(item.id),
        "food_name": item.food_name,
        "quantity": item.quantity,
        "unit": item.unit,
        "calories": item.calories,
        "protein_g": item.protein_g,
        "carbs_g": item.carbs_g,
        "fat_g": item.fat_g,
        "fiber_g": item.fiber_g,
        "sugar_g": item.sugar_g,
        "sodium_mg": item.sodium_mg,
        "saturated_fat_g": item.saturated_fat_g,
        "calcium_mg": item.calcium_mg,
        "iron_mg": item.iron_mg,
        "potassium_mg": item.potassium_mg,
        "magnesium_mg": item.magnesium_mg,
        "zinc_mg": item.zinc_mg,
        "vitamin_c_mg": item.vitamin_c_mg,
        "vitamin_d_ug": item.vitamin_d_ug,
        "vitamin_b12_ug": item.vitamin_b12_ug,
        "omega3_g": item.omega3_g,
        "confidence": item.confidence,
        "logged_at": item.created_at.isoformat() if item.created_at else None,
    }


def _build_day_response(user: User, target_date: date, db: Session) -> dict:
    logs = (
        db.query(FoodLog)
        .filter(FoodLog.user_id == user.id, FoodLog.log_date == target_date)
        .order_by(FoodLog.created_at.asc())
        .all()
    )

    all_items = []
    totals = dict(calories=0.0, protein_g=0.0, carbs_g=0.0, fat_g=0.0, fiber_g=0.0,
                  sugar_g=0.0, sodium_mg=0.0)

    for log in logs:
        for item in log.items:
            all_items.append({**_serialize_item(item), "source": log.source})
            for key in totals:
                totals[key] += getattr(item, key) or 0.0

    totals = {k: round(v, 1) for k, v in totals.items()}

    target = _get_or_create_target(user, db)
    db.commit()

    water_total = db.query(func.sum(WaterLog.amount_ml)).filter(
        WaterLog.user_id == user.id,
        WaterLog.log_date == target_date,
    ).scalar() or 0

    return {
        "date": target_date.isoformat(),
        "totals": totals,
        "targets": {
            "calories": target.calories,
            "protein_g": target.protein_g,
            "carbs_g": target.carbs_g,
            "fat_g": target.fat_g,
            "fiber_g": target.fiber_g,
            "water_ml": target.water_ml,
        },
        "water_ml": int(water_total),
        "items": all_items,
    }


def _save_food_log(user: User, parsed: dict, log_date: date, raw_input: str, source: str, db: Session) -> list[FoodLogItem]:
    food_log = FoodLog(
        user_id=user.id,
        log_date=log_date,
        raw_input=raw_input,
        source=source,
        sage_reply=parsed.get("sage_reply", ""),
    )
    db.add(food_log)
    db.flush()

    saved = []
    for item_data in parsed.get("items", []):
        item = FoodLogItem(
            log_id=food_log.id,
            user_id=user.id,
            log_date=log_date,
            food_name=item_data.get("food_name", "unknown"),
            quantity=item_data.get("quantity"),
            unit=item_data.get("unit"),
            calories=item_data.get("calories"),
            protein_g=item_data.get("protein_g"),
            carbs_g=item_data.get("carbs_g"),
            fat_g=item_data.get("fat_g"),
            fiber_g=item_data.get("fiber_g"),
            sugar_g=item_data.get("sugar_g"),
            sodium_mg=item_data.get("sodium_mg"),
            saturated_fat_g=item_data.get("saturated_fat_g"),
            calcium_mg=item_data.get("calcium_mg"),
            iron_mg=item_data.get("iron_mg"),
            potassium_mg=item_data.get("potassium_mg"),
            magnesium_mg=item_data.get("magnesium_mg"),
            zinc_mg=item_data.get("zinc_mg"),
            vitamin_c_mg=item_data.get("vitamin_c_mg"),
            vitamin_d_ug=item_data.get("vitamin_d_ug"),
            vitamin_b12_ug=item_data.get("vitamin_b12_ug"),
            omega3_g=item_data.get("omega3_g"),
            confidence=item_data.get("confidence"),
        )
        db.add(item)
        saved.append(item)

    db.commit()
    return saved


def _serialize_custom_food(cf: CustomFood) -> dict:
    return {
        "id": str(cf.id),
        "name": cf.name,
        "is_meal": cf.is_meal,
        "quantity": cf.quantity,
        "unit": cf.unit,
        "calories": cf.calories,
        "protein_g": cf.protein_g,
        "carbs_g": cf.carbs_g,
        "fat_g": cf.fat_g,
        "fiber_g": cf.fiber_g,
        "sugar_g": cf.sugar_g,
        "sodium_mg": cf.sodium_mg,
        "saturated_fat_g": cf.saturated_fat_g,
        "calcium_mg": cf.calcium_mg,
        "iron_mg": cf.iron_mg,
        "potassium_mg": cf.potassium_mg,
        "magnesium_mg": cf.magnesium_mg,
        "zinc_mg": cf.zinc_mg,
        "vitamin_c_mg": cf.vitamin_c_mg,
        "vitamin_d_ug": cf.vitamin_d_ug,
        "vitamin_b12_ug": cf.vitamin_b12_ug,
        "omega3_g": cf.omega3_g,
        "meal_items": cf.meal_items,
        "created_at": cf.created_at.isoformat() if cf.created_at else None,
    }


# ── Routes ───────────────────────────────────────────────────────────────────

# NOTE: /search must be defined BEFORE /{clerk_id}/... routes so FastAPI
# doesn't try to match the literal string "search" as a clerk_id.
@router.get("/search")
async def search_foods(q: str, page_size: int = 15):
    """Proxy USDA FoodData Central search. Returns normalized food items."""
    if not q or len(q.strip()) < 2:
        return {"foods": []}

    async with httpx.AsyncClient(timeout=10) as client:
        try:
            resp = await client.get(USDA_SEARCH_URL, params={
                "query": q.strip(),
                "api_key": settings.usda_api_key,
                "pageSize": page_size,
                "dataType": "Foundation,SR Legacy,Survey (FNDDS),Branded",
            })
            resp.raise_for_status()
        except httpx.HTTPError as e:
            raise HTTPException(status_code=502, detail=f"USDA API error: {e}")

    data = resp.json()
    results = []

    for food in data.get("foods", []):
        nutrients: dict[str, float] = {}
        for n in food.get("foodNutrients", []):
            nid = n.get("nutrientId") or n.get("nutrientNumber")
            if isinstance(nid, str):
                try:
                    nid = int(nid)
                except ValueError:
                    continue
            if nid in NUTRIENT_MAP:
                val = n.get("value") or n.get("amount") or 0
                nutrients[NUTRIENT_MAP[nid]] = round(float(val), 2)

        serving_size = food.get("servingSize")
        serving_unit = food.get("servingSizeUnit") or "g"
        if serving_size and serving_size > 0:
            scale = serving_size / 100.0
            nutrients = {k: round(v * scale, 2) for k, v in nutrients.items()}
        else:
            serving_size = 100
            serving_unit = "g"

        results.append({
            "fdc_id": food.get("fdcId"),
            "description": food.get("description", ""),
            "brand": food.get("brandOwner") or food.get("brandName") or "",
            "data_type": food.get("dataType", ""),
            "serving_size": serving_size,
            "serving_unit": serving_unit,
            **nutrients,
        })

    return {"foods": results}


@router.get("/{clerk_id}/today")
async def get_today(clerk_id: str, log_date: Optional[str] = None, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    return _build_day_response(user, _parse_date(log_date), db)


@router.get("/{clerk_id}/week")
async def get_week(clerk_id: str, end_date: Optional[str] = None, db: Session = Depends(get_db)):
    """Return last 7 days of nutrition summaries (totals only, no item details)."""
    user = _get_user(clerk_id, db)
    target = _get_or_create_target(user, db)
    db.commit()

    end = _parse_date(end_date)
    days = []
    for i in range(6, -1, -1):
        day = end - timedelta(days=i)

        # Aggregate totals for this day
        row = db.query(
            func.sum(FoodLogItem.calories).label("calories"),
            func.sum(FoodLogItem.protein_g).label("protein_g"),
            func.sum(FoodLogItem.carbs_g).label("carbs_g"),
            func.sum(FoodLogItem.fat_g).label("fat_g"),
            func.sum(FoodLogItem.fiber_g).label("fiber_g"),
        ).filter(
            FoodLogItem.user_id == user.id,
            FoodLogItem.log_date == day,
        ).first()

        water = db.query(func.sum(WaterLog.amount_ml)).filter(
            WaterLog.user_id == user.id,
            WaterLog.log_date == day,
        ).scalar() or 0

        cal = round(row.calories or 0, 0)
        prot = round(row.protein_g or 0, 1)

        days.append({
            "date": day.isoformat(),
            "day_label": day.strftime("%a"),
            "calories": cal,
            "protein_g": prot,
            "carbs_g": round(row.carbs_g or 0, 1),
            "fat_g": round(row.fat_g or 0, 1),
            "fiber_g": round(row.fiber_g or 0, 1),
            "water_ml": int(water),
            "cal_pct": min(100, round(cal / target.calories * 100)) if target.calories else 0,
            "protein_hit": prot >= target.protein_g * 0.9,
            "has_data": cal > 0 or prot > 0,
        })

    return {
        "days": days,
        "targets": {
            "calories": target.calories,
            "protein_g": target.protein_g,
            "water_ml": target.water_ml,
        },
    }


@router.post("/{clerk_id}/log/text")
async def log_text(clerk_id: str, body: TextLogRequest, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    log_date = _parse_date(body.log_date)
    parsed = parse_nutrition_text(body.text)

    if not parsed.get("is_nutrition_log") or not parsed.get("items"):
        return {
            "logged": False,
            "sage_reply": parsed.get("sage_reply", "I couldn't identify any food in that message."),
            "items": [],
        }

    saved = _save_food_log(user, parsed, log_date, body.text, "chat", db)
    return {
        "logged": True,
        "sage_reply": parsed.get("sage_reply", ""),
        "items": [_serialize_item(i) for i in saved],
        "log_date": log_date.isoformat(),
    }


@router.post("/{clerk_id}/log/photo")
async def log_photo(
    clerk_id: str,
    file: UploadFile = File(...),
    log_date: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    user = _get_user(clerk_id, db)

    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported image type: {file.content_type}")

    image_bytes = await file.read()
    if len(image_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 5MB)")

    target_date = _parse_date(log_date)
    parsed = parse_nutrition_image(image_bytes, file.content_type)

    if not parsed.get("is_nutrition_log") or not parsed.get("items"):
        return {
            "logged": False,
            "sage_reply": parsed.get("sage_reply", "Couldn't identify food in that image."),
            "items": [],
        }

    saved = _save_food_log(user, parsed, target_date, "image upload", "photo", db)
    return {
        "logged": True,
        "sage_reply": parsed.get("sage_reply", ""),
        "items": [_serialize_item(i) for i in saved],
        "log_date": target_date.isoformat(),
    }


@router.post("/{clerk_id}/log/direct")
async def log_direct(clerk_id: str, body: DirectLogRequest, db: Session = Depends(get_db)):
    """Save pre-computed food items directly — no LLM call. Used for recent foods re-log."""
    user = _get_user(clerk_id, db)
    log_date = _parse_date(body.log_date)

    food_log = FoodLog(
        user_id=user.id,
        log_date=log_date,
        raw_input="[quick add]",
        source="manual",
        sage_reply="",
    )
    db.add(food_log)
    db.flush()

    saved = []
    for d in body.items:
        item = FoodLogItem(
            log_id=food_log.id,
            user_id=user.id,
            log_date=log_date,
            food_name=d.food_name,
            quantity=d.quantity,
            unit=d.unit,
            calories=d.calories,
            protein_g=d.protein_g,
            carbs_g=d.carbs_g,
            fat_g=d.fat_g,
            fiber_g=d.fiber_g,
            sugar_g=d.sugar_g,
            sodium_mg=d.sodium_mg,
            saturated_fat_g=d.saturated_fat_g,
            calcium_mg=d.calcium_mg,
            iron_mg=d.iron_mg,
            potassium_mg=d.potassium_mg,
            magnesium_mg=d.magnesium_mg,
            zinc_mg=d.zinc_mg,
            vitamin_c_mg=d.vitamin_c_mg,
            vitamin_d_ug=d.vitamin_d_ug,
            vitamin_b12_ug=d.vitamin_b12_ug,
            omega3_g=d.omega3_g,
            confidence=d.confidence,
        )
        db.add(item)
        saved.append(item)

    db.commit()
    return {"logged": True, "items": [_serialize_item(i) for i in saved]}


@router.patch("/{clerk_id}/items/{item_id}")
async def update_item(clerk_id: str, item_id: str, body: ItemPatch, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    item = db.query(FoodLogItem).filter(
        FoodLogItem.id == item_id,
        FoodLogItem.user_id == user.id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(item, field, value)

    item.confidence = 1.0  # user edited = definitive
    db.commit()
    return _serialize_item(item)


@router.delete("/{clerk_id}/items/{item_id}")
async def delete_item(clerk_id: str, item_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    item = db.query(FoodLogItem).filter(
        FoodLogItem.id == item_id,
        FoodLogItem.user_id == user.id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"deleted": True}


@router.post("/{clerk_id}/copy-day")
async def copy_day(clerk_id: str, body: CopyDayRequest, db: Session = Depends(get_db)):
    """Copy all food items from one day to another (e.g. repeat yesterday's meals)."""
    user = _get_user(clerk_id, db)
    from_date = _parse_date(body.from_date)
    to_date = _parse_date(body.to_date)

    source_items = db.query(FoodLogItem).filter(
        FoodLogItem.user_id == user.id,
        FoodLogItem.log_date == from_date,
    ).all()

    if not source_items:
        return {"copied": 0, "items": []}

    # Create a single log entry for the copied items
    new_log = FoodLog(
        user_id=user.id,
        log_date=to_date,
        raw_input=f"Copied from {from_date.isoformat()}",
        source="manual",
        sage_reply="",
    )
    db.add(new_log)
    db.flush()

    new_items = []
    for src in source_items:
        item = FoodLogItem(
            log_id=new_log.id,
            user_id=user.id,
            log_date=to_date,
            food_name=src.food_name,
            quantity=src.quantity,
            unit=src.unit,
            calories=src.calories,
            protein_g=src.protein_g,
            carbs_g=src.carbs_g,
            fat_g=src.fat_g,
            fiber_g=src.fiber_g,
            sugar_g=src.sugar_g,
            sodium_mg=src.sodium_mg,
            saturated_fat_g=src.saturated_fat_g,
            calcium_mg=src.calcium_mg,
            iron_mg=src.iron_mg,
            potassium_mg=src.potassium_mg,
            magnesium_mg=src.magnesium_mg,
            zinc_mg=src.zinc_mg,
            vitamin_c_mg=src.vitamin_c_mg,
            vitamin_d_ug=src.vitamin_d_ug,
            vitamin_b12_ug=src.vitamin_b12_ug,
            omega3_g=src.omega3_g,
            confidence=src.confidence,
        )
        db.add(item)
        new_items.append(item)

    db.commit()
    return {
        "copied": len(new_items),
        "items": [_serialize_item(i) for i in new_items],
    }


@router.get("/{clerk_id}/water")
async def get_water(clerk_id: str, log_date: Optional[str] = None, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    target_date = _parse_date(log_date)
    target = _get_or_create_target(user, db)
    db.commit()

    total = db.query(func.sum(WaterLog.amount_ml)).filter(
        WaterLog.user_id == user.id,
        WaterLog.log_date == target_date,
    ).scalar() or 0

    return {"water_ml": int(total), "target_ml": target.water_ml}


@router.post("/{clerk_id}/water")
async def add_water(clerk_id: str, body: WaterAdd, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    log_date = _parse_date(body.log_date)

    entry = WaterLog(
        user_id=user.id,
        log_date=log_date,
        amount_ml=body.amount_ml,
    )
    db.add(entry)
    db.commit()

    total = db.query(func.sum(WaterLog.amount_ml)).filter(
        WaterLog.user_id == user.id,
        WaterLog.log_date == log_date,
    ).scalar() or 0

    return {"water_ml": max(0, int(total))}


@router.get("/{clerk_id}/recent")
async def get_recent_foods(clerk_id: str, limit: int = 10, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)

    rows = (
        db.query(
            FoodLogItem.food_name,
            FoodLogItem.quantity,
            FoodLogItem.unit,
            FoodLogItem.calories,
            FoodLogItem.protein_g,
            FoodLogItem.carbs_g,
            FoodLogItem.fat_g,
            FoodLogItem.fiber_g,
            func.count(FoodLogItem.food_name).label("times_logged"),
        )
        .filter(FoodLogItem.user_id == user.id)
        .group_by(
            FoodLogItem.food_name,
            FoodLogItem.quantity,
            FoodLogItem.unit,
            FoodLogItem.calories,
            FoodLogItem.protein_g,
            FoodLogItem.carbs_g,
            FoodLogItem.fat_g,
            FoodLogItem.fiber_g,
        )
        .order_by(func.count(FoodLogItem.food_name).desc())
        .limit(limit)
        .all()
    )

    return [
        {
            "food_name": r.food_name,
            "quantity": r.quantity,
            "unit": r.unit,
            "calories": r.calories,
            "protein_g": r.protein_g,
            "carbs_g": r.carbs_g,
            "fat_g": r.fat_g,
            "fiber_g": r.fiber_g,
            "times_logged": r.times_logged,
        }
        for r in rows
    ]


@router.get("/{clerk_id}/targets")
async def get_targets(clerk_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    target = _get_or_create_target(user, db)
    db.commit()
    return {
        "calories": target.calories,
        "protein_g": target.protein_g,
        "carbs_g": target.carbs_g,
        "fat_g": target.fat_g,
        "fiber_g": target.fiber_g,
        "water_ml": target.water_ml,
    }


@router.put("/{clerk_id}/targets")
async def update_targets(clerk_id: str, body: TargetUpdate, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    target = _get_or_create_target(user, db)

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(target, field, value)

    target.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"updated": True}


# ── Custom Foods ─────────────────────────────────────────────────────────────

@router.get("/{clerk_id}/custom-foods")
async def get_custom_foods(clerk_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    foods = db.query(CustomFood).filter(CustomFood.user_id == user.id).order_by(CustomFood.created_at.desc()).all()
    return [_serialize_custom_food(f) for f in foods]


@router.post("/{clerk_id}/custom-foods")
async def create_custom_food(clerk_id: str, body: CustomFoodBody, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    cf = CustomFood(user_id=user.id, **body.model_dump())
    db.add(cf)
    db.commit()
    return _serialize_custom_food(cf)


@router.put("/{clerk_id}/custom-foods/{food_id}")
async def update_custom_food(clerk_id: str, food_id: str, body: CustomFoodBody, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    cf = db.query(CustomFood).filter(CustomFood.id == food_id, CustomFood.user_id == user.id).first()
    if not cf:
        raise HTTPException(status_code=404, detail="Custom food not found")
    for field, value in body.model_dump().items():
        setattr(cf, field, value)
    db.commit()
    return _serialize_custom_food(cf)


@router.delete("/{clerk_id}/custom-foods/{food_id}")
async def delete_custom_food(clerk_id: str, food_id: str, db: Session = Depends(get_db)):
    user = _get_user(clerk_id, db)
    cf = db.query(CustomFood).filter(CustomFood.id == food_id, CustomFood.user_id == user.id).first()
    if not cf:
        raise HTTPException(status_code=404, detail="Custom food not found")
    db.delete(cf)
    db.commit()
    return {"deleted": True}
