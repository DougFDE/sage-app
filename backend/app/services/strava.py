"""
Strava API client. Uses the refresh token to get a fresh access token on each sync.
No OAuth flow needed — we store the refresh token directly in .env for single-user use.
"""
import httpx
from datetime import datetime, timezone
from app.core.config import settings

STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token"
STRAVA_API_BASE = "https://www.strava.com/api/v3"


def get_access_token() -> str:
    """Exchange refresh token for a fresh access token."""
    resp = httpx.post(STRAVA_TOKEN_URL, data={
        "client_id": settings.strava_client_id,
        "client_secret": settings.strava_client_secret,
        "refresh_token": settings.strava_refresh_token,
        "grant_type": "refresh_token",
    }, timeout=10)
    resp.raise_for_status()
    return resp.json()["access_token"]


def fetch_activities(access_token: str, per_page: int = 100) -> list[dict]:
    """Fetch most recent activities from Strava (runs only)."""
    resp = httpx.get(
        f"{STRAVA_API_BASE}/athlete/activities",
        headers={"Authorization": f"Bearer {access_token}"},
        params={"per_page": per_page, "page": 1},
        timeout=15,
    )
    resp.raise_for_status()
    activities = resp.json()
    # Filter to runs only
    return [a for a in activities if a.get("type") == "Run"]


def parse_activity(a: dict, user_id) -> dict:
    """Convert a raw Strava activity dict to our DB field dict."""
    start_dt = datetime.fromisoformat(a["start_date"].replace("Z", "+00:00"))
    return {
        "strava_id": str(a["id"]),
        "user_id": user_id,
        "name": a.get("name"),
        "distance_meters": a.get("distance", 0),
        "moving_time_seconds": a.get("moving_time", 0),
        "elapsed_time_seconds": a.get("elapsed_time", 0),
        "avg_speed_mps": a.get("average_speed"),
        "total_elevation_gain": a.get("total_elevation_gain"),
        "start_date": start_dt,
        "location_city": a.get("location_city"),
        "location_country": a.get("location_country"),
        "map_polyline": a.get("map", {}).get("summary_polyline"),
    }
