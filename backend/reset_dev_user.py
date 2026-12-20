"""
Reset all data for dev-user-1. Run this once to wipe test data before real tracking begins.
Usage: python reset_dev_user.py (from backend/ with venv active)
"""
from app.core.database import SessionLocal
from app.models import User, Skill, Log, Quest
from app.models.achievement import UserAchievement

db = SessionLocal()

user = db.query(User).filter(User.clerk_id == "dev-user-1").first()
if not user:
    print("User dev-user-1 not found.")
    db.close()
    exit(1)

user_name = user.name
user_id = user.id

deleted_logs = db.query(Log).filter(Log.user_id == user_id).delete()
deleted_skills = db.query(Skill).filter(Skill.user_id == user_id).delete()
deleted_quests = db.query(Quest).filter(Quest.user_id == user_id).delete()
deleted_achievements = db.query(UserAchievement).filter(UserAchievement.user_id == user_id).delete()

db.commit()
db.close()

print(f"Reset complete for '{user_name}':")
print(f"  Logs deleted:         {deleted_logs}")
print(f"  Skills deleted:       {deleted_skills}")
print(f"  Quests deleted:       {deleted_quests}")
print(f"  Achievements deleted: {deleted_achievements}")
print("You're starting fresh.")
