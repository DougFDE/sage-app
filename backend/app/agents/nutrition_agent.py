"""
Parses food logs into structured nutritional data using Claude.
Supports text input and image input (base64).
Only called after keyword detection confirms nutrition intent.
"""
import re
import json
import base64
import anthropic
from app.core.config import settings

client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

# Quick keyword check before making an API call
_NUTRITION_PATTERN = re.compile(
    r'\b(ate|eat|eating|had|have|drank|drink|drinking|consumed|meal|breakfast|lunch|dinner'
    r'|snack|food|calories?|protein|carbs?|fat|fiber|macros?|nutrition'
    r'|coffee|tea|juice|shake|smoothie|protein\s*shake|water'
    r'|chicken|beef|fish|salmon|tuna|eggs?|rice|pasta|bread|oats?|oatmeal'
    r'|salad|burger|pizza|sandwich|wrap|bowl|soup|steak|sushi'
    r'|apple|banana|orange|berries|fruit|vegetables?|veggies'
    r'|yogurt|milk|cheese|whey|casein|creatine'
    r'|restaurant|takeout|take.?out|delivery|cooked|grilled|baked)\b',
    re.IGNORECASE
)

NUTRITION_PARSE_SYSTEM = """You are SAGE's nutrition parser. Extract all food items from the user's message and estimate their nutritional content.

Return a JSON object in exactly this format:
{
  "is_nutrition_log": <true if this describes food/drink consumption, false otherwise>,
  "sage_reply": "<brief friendly acknowledgment from SAGE, 1-2 sentences, casual tone>",
  "items": [
    {
      "food_name": "<specific food name>",
      "quantity": <number or null>,
      "unit": "<g, oz, cup, piece, slice, tbsp, tsp, ml, serving, scoop, or null>",
      "calories": <float>,
      "protein_g": <float>,
      "carbs_g": <float>,
      "fat_g": <float>,
      "fiber_g": <float>,
      "sugar_g": <float or null>,
      "sodium_mg": <float or null>,
      "saturated_fat_g": <float or null>,
      "calcium_mg": <float or null>,
      "iron_mg": <float or null>,
      "potassium_mg": <float or null>,
      "magnesium_mg": <float or null>,
      "zinc_mg": <float or null>,
      "vitamin_c_mg": <float or null>,
      "vitamin_d_ug": <float or null>,
      "vitamin_b12_ug": <float or null>,
      "omega3_g": <float or null>,
      "confidence": <0.0 to 1.0 — how confident you are in the nutrition estimate>
    }
  ]
}

Rules:
- Use realistic nutritional values based on your knowledge. Be accurate, not conservative.
- If quantity is vague (e.g. "some rice"), assume a typical serving size.
- Separate combined items: "eggs and toast" → two items, not one.
- For restaurant/fast food items, use standard menu item values.
- confidence: 0.9+ for well-known items, 0.7-0.9 for reasonable estimates, <0.7 for vague descriptions.
- For micronutrients you genuinely cannot estimate, return null rather than guessing.
- sage_reply should be short, warm, and match SAGE's personality (dry humor, gaming references OK).
- Return only valid JSON, no markdown fences.
"""

NUTRITION_IMAGE_SYSTEM = """You are SAGE's nutrition parser analyzing a photo of food.

Identify every visible food item in the image and estimate portion sizes from visual cues (plate size, utensils, context).

Return a JSON object in exactly this format:
{
  "is_nutrition_log": true,
  "sage_reply": "<brief friendly acknowledgment from SAGE, 1-2 sentences>",
  "items": [
    {
      "food_name": "<specific food name>",
      "quantity": <estimated number or null>,
      "unit": "<g, oz, cup, piece, slice, or null>",
      "calories": <float>,
      "protein_g": <float>,
      "carbs_g": <float>,
      "fat_g": <float>,
      "fiber_g": <float>,
      "sugar_g": <float or null>,
      "sodium_mg": <float or null>,
      "saturated_fat_g": <float or null>,
      "calcium_mg": <float or null>,
      "iron_mg": <float or null>,
      "potassium_mg": <float or null>,
      "magnesium_mg": <float or null>,
      "zinc_mg": <float or null>,
      "vitamin_c_mg": <float or null>,
      "vitamin_d_ug": <float or null>,
      "vitamin_b12_ug": <float or null>,
      "omega3_g": <float or null>,
      "confidence": <0.0 to 1.0 — lower for hard-to-estimate portions>
    }
  ]
}

Rules:
- Be specific: "grilled chicken breast (~150g)" not just "chicken".
- Use plate/hand/utensil size as reference for portion estimation.
- If the image is unclear or not food, set is_nutrition_log to false and items to [].
- confidence typically 0.6-0.8 for photos since exact portions are uncertain.
- Return only valid JSON, no markdown fences.
"""


def is_nutrition_log(text: str) -> bool:
    """Fast keyword check — avoids API call for non-food messages."""
    return bool(_NUTRITION_PATTERN.search(text))


def _clean_json(raw: str) -> dict:
    """Strip markdown fences if present and parse JSON."""
    raw = raw.strip()
    if raw.startswith("```"):
        parts = raw.split("```")
        raw = parts[1] if len(parts) > 1 else raw
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def parse_nutrition_text(text: str) -> dict:
    """
    Parse a text food log into structured nutrition data.
    Returns {"is_nutrition_log": bool, "sage_reply": str, "items": [...]}
    """
    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=2048,
        system=NUTRITION_PARSE_SYSTEM,
        messages=[{"role": "user", "content": text}],
    )
    return _clean_json(response.content[0].text)


def parse_nutrition_image(image_bytes: bytes, media_type: str = "image/jpeg") -> dict:
    """
    Parse a food photo into structured nutrition data using Claude vision.
    image_bytes: raw image bytes
    media_type: "image/jpeg", "image/png", "image/webp", or "image/gif"
    Returns {"is_nutrition_log": bool, "sage_reply": str, "items": [...]}
    """
    image_data = base64.standard_b64encode(image_bytes).decode("utf-8")

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=2048,
        system=NUTRITION_IMAGE_SYSTEM,
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": media_type,
                            "data": image_data,
                        },
                    },
                    {
                        "type": "text",
                        "text": "What did I eat? Please log the nutrition for everything in this photo.",
                    },
                ],
            }
        ],
    )
    return _clean_json(response.content[0].text)
