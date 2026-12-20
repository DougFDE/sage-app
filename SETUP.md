# SAGE: Setup Guide

## 1. Backend .env

Create `backend/.env` from `backend/.env.example`:

```
DATABASE_URL=postgresql://postgres:[password]@db.[ref].supabase.co:5432/postgres
ANTHROPIC_API_KEY=sk-ant-...   (same key as your DM project)
SECRET_KEY=any-random-string
```

Get a free Postgres DB: https://supabase.com, create a project, go to Settings > Database > Connection string.

## 2. Run DB migrations

```bash
cd backend
source venv/Scripts/activate     # Windows: venv\Scripts\activate
alembic revision --autogenerate -m "init"
alembic upgrade head
```

## 3. Create the dev user

Once the DB is migrated, hit this endpoint once to create your user:

```bash
curl -X POST http://localhost:8000/users/ \
  -H "Content-Type: application/json" \
  -d '{"clerk_id": "dev-user-1", "name": "Douglas"}'
```

## 4. Start backend

```bash
cd backend
source venv/Scripts/activate
uvicorn app.main:app --reload --port 8000
```

## 5. Start frontend

```bash
cd frontend
npm run dev
```

Open http://localhost:3000 (or whichever port Next.js picks)

## 6. Generate first quests

After creating the user, hit:
```bash
curl -X POST http://localhost:8000/quests/dev-user-1/generate-weekly
```
