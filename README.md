# SAGE

A self-improvement app that runs your life like an RPG. You tell SAGE what you did in plain language ("hit legs, squat 225 for 5, then read 30 pages") and a set of Claude agents turn it into structured data, XP and levels across skills like fitness, code, sleep, reading and nutrition. SAGE then hands out weekly quests and boss fights aimed at whatever you've been neglecting.

I built it for myself because every habit tracker I tried wanted me to fill in forms. Talking is easier than tapping, so the whole thing is built around one chat box and agents that do the bookkeeping.

![SAGE on mobile: dashboard, quest board, achievements](docs/screens.png)

## The agents

Each agent has one job and its own prompt:

- **SAGE** (`agents/sage.py`): the chat personality. Handles the conversation and hands logs to the parsers.
- **Log processor:** turns a free-text log into activities, skills and XP. Every parse comes with a confidence score, and below 0.75 it asks a short clarifying question instead of guessing.
- **Gym agent:** parses sets, reps and weight, and estimates one-rep maxes with the Epley formula to track PRs.
- **Nutrition agent:** parses meals from text or from a photo of the plate (Claude vision).
- **Reading agent** and **Librarian:** log reading sessions and recommend what to read next.
- **Quest generator:** writes weekly missions and boss fights from your recent activity.
- **Onboarding:** interviews a new user and builds their starting character sheet.
- **Therapist agent:** generates short mindfulness exercises.

## How it works

- **XP curve:** going from level N to N+1 costs `100 × 1.08^(N-1)` XP. Early levels come fast, later ones take real consistency.
- **Integrations:** Strava for runs, photos for meals, and a chat log for everything else.
- **Social:** friends, a feed of level-ups and boss kills, and reactions.

## Stack

- **Backend:** Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL (Supabase), Anthropic SDK
- **Frontend:** Next.js, React, TypeScript, Tailwind, Framer Motion, Clerk for auth

## Running it

See `SETUP.md` for the full steps. Short version:

```bash
# backend
cd backend
pip install -r requirements.txt
cp .env.example .env          # DATABASE_URL, ANTHROPIC_API_KEY, SECRET_KEY
alembic upgrade head
python seed_test_data.py      # optional demo data
uvicorn app.main:app --reload --port 8000

# frontend
cd frontend
npm install
npm run dev
```

The frontend falls back to built-in demo data when the backend isn't running, which is how the screenshots above were taken.

## Status

Personal project. Next up: hosting it for a few friends, then a PWA so it installs on a phone like a native app.
