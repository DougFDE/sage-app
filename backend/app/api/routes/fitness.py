from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, HTMLResponse
from sqlalchemy.orm import Session
import httpx
from app.core.database import get_db
from app.core.config import settings
from app.models import User
from app.models.gym import GymSession, GymSet, PersonalRecord
from app.models.strava import StravaActivity
from app.agents.gym_agent import epley_1rm
from app.services.strava import get_access_token, fetch_activities, parse_activity
from datetime import timezone

router = APIRouter(prefix="/fitness", tags=["fitness"])

STRAVA_AUTH_URL = "https://www.strava.com/oauth/authorize"
STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token"
STRAVA_CALLBACK = "http://localhost:8001/fitness/strava/callback"


@router.get("/strava/auth")
async def strava_auth():
    """Redirect to Strava OAuth with activity:read scope."""
    url = (
        f"{STRAVA_AUTH_URL}"
        f"?client_id={settings.strava_client_id}"
        f"&response_type=code"
        f"&redirect_uri={STRAVA_CALLBACK}"
        f"&approval_prompt=auto"
        f"&scope=activity:read_all"
    )
    return RedirectResponse(url)


@router.get("/strava/callback")
async def strava_callback(request: Request):
    """Handle Strava OAuth callback, exchange code for tokens."""
    code = request.query_params.get("code")
    error = request.query_params.get("error")

    if error or not code:
        return HTMLResponse(f"<h3>Authorization failed: {error}</h3>", status_code=400)

    resp = httpx.post(STRAVA_TOKEN_URL, data={
        "client_id": settings.strava_client_id,
        "client_secret": settings.strava_client_secret,
        "code": code,
        "grant_type": "authorization_code",
    }, timeout=10)
    resp.raise_for_status()
    data = resp.json()

    refresh_token = data.get("refresh_token", "")
    athlete = data.get("athlete", {})

    return HTMLResponse(f"""
    <html><body style="font-family:monospace;background:#0a0b0f;color:#f0f0f0;padding:40px">
    <h2 style="color:#22c55e">Strava Connected!</h2>
    <p>Athlete: {athlete.get('firstname', '')} {athlete.get('lastname', '')}</p>
    <p>Copy this refresh token into your <code>.env</code> as <code>STRAVA_REFRESH_TOKEN</code>:</p>
    <pre style="background:#12151c;padding:16px;border-radius:8px;color:#d4af37;word-break:break-all">{refresh_token}</pre>
    <p style="color:#8a8fa8">After updating .env, restart the backend and sync your runs.</p>
    </body></html>
    """)


@router.get("/{clerk_id}/gym")
async def get_gym_history(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    sessions = (
        db.query(GymSession)
        .filter(GymSession.user_id == user.id)
        .order_by(GymSession.session_date.desc())
        .limit(50)
        .all()
    )

    # Get PRs for badge marking (exclude superseded records)
    prs = db.query(PersonalRecord).filter(
        PersonalRecord.user_id == user.id,
        PersonalRecord.superseded_at == None,
    ).all()
    pr_map = {p.exercise_name: p.estimated_1rm for p in prs}

    result = []
    for session in sessions:
        # Group sets by exercise
        exercises_map: dict[str, list] = {}
        for s in session.sets:
            if s.exercise_name not in exercises_map:
                exercises_map[s.exercise_name] = []
            exercises_map[s.exercise_name].append({
                "set_number": s.set_number,
                "weight_lbs": s.weight_lbs,
                "reps": s.reps,
                "estimated_1rm": s.estimated_1rm,
            })

        exercises = []
        for name, sets in exercises_map.items():
            best_e1rm = max((s["estimated_1rm"] or 0) for s in sets)
            exercises.append({
                "name": name,
                "sets": sets,
                "is_pr": best_e1rm >= (pr_map.get(name) or 0) and best_e1rm > 0,
            })

        result.append({
            "session_id": str(session.id),
            "date": session.session_date.isoformat(),
            "exercises": exercises,
        })

    return result


@router.get("/{clerk_id}/gym/prs")
async def get_prs(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    prs = (
        db.query(PersonalRecord)
        .filter(
            PersonalRecord.user_id == user.id,
            PersonalRecord.superseded_at == None,
        )
        .order_by(PersonalRecord.exercise_name)
        .all()
    )

    return [
        {
            "exercise_name": pr.exercise_name,
            "weight_lbs": pr.weight_lbs,
            "reps": pr.reps,
            "estimated_1rm": pr.estimated_1rm,
            "achieved_at": pr.achieved_at.isoformat(),
        }
        for pr in prs
    ]


@router.get("/{clerk_id}/runs")
async def get_runs(clerk_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    activities = (
        db.query(StravaActivity)
        .filter(StravaActivity.user_id == user.id)
        .order_by(StravaActivity.start_date.desc())
        .limit(100)
        .all()
    )

    def format_run(a: StravaActivity) -> dict:
        distance_miles = (a.distance_meters or 0) / 1609.34
        moving_minutes = (a.moving_time_seconds or 0) / 60
        pace_min_per_mile = moving_minutes / distance_miles if distance_miles > 0 else 0
        pace_min = int(pace_min_per_mile)
        pace_sec = int((pace_min_per_mile - pace_min) * 60)

        elapsed_min = (a.elapsed_time_seconds or 0) // 60
        elapsed_sec = (a.elapsed_time_seconds or 0) % 60

        return {
            "strava_id": a.strava_id,
            "name": a.name,
            "date": a.start_date.isoformat(),
            "distance_miles": round(distance_miles, 2),
            "moving_time_seconds": a.moving_time_seconds,
            "elapsed_time_formatted": f"{elapsed_min}:{elapsed_sec:02d}",
            "pace_formatted": f"{pace_min}:{pace_sec:02d} /mi",
            "elevation_gain_ft": round((a.total_elevation_gain or 0) * 3.281, 0),
            "location": " ".join(filter(None, [a.location_city, a.location_country])) or None,
        }

    return [format_run(a) for a in activities]


@router.post("/{clerk_id}/strava/sync")
async def sync_strava(clerk_id: str, db: Session = Depends(get_db)):
    """Pull latest runs from Strava and upsert into the DB."""
    user = db.query(User).filter(User.clerk_id == clerk_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        token = get_access_token()
        raw_activities = fetch_activities(token)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Strava error: {str(e)}")

    added = 0
    skipped = 0
    for raw in raw_activities:
        strava_id = str(raw["id"])
        existing = db.query(StravaActivity).filter(
            StravaActivity.strava_id == strava_id
        ).first()
        if existing:
            skipped += 1
            continue

        data = parse_activity(raw, user.id)
        db.add(StravaActivity(**data))
        added += 1

    db.commit()
    return {"added": added, "skipped": skipped, "total": len(raw_activities)}
