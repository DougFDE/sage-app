from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import chat, users, onboarding, quests, fitness, nutrition, mindfulness, reading, sleep
from app.core.database import engine, Base
import app.models  # ensure all models are registered before create_all

app = FastAPI(title="SAGE API", version="0.1.0")

# Create any new tables that don't exist yet (safe to run every startup)
Base.metadata.create_all(bind=engine)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:8001"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(chat.router)
app.include_router(onboarding.router)
app.include_router(quests.router)
app.include_router(fitness.router)
app.include_router(nutrition.router)
app.include_router(mindfulness.router)
app.include_router(reading.router)
app.include_router(sleep.router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "SAGE API"}
