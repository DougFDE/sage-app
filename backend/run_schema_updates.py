"""
Schema update script — run once to apply all structural DB improvements.
Safe to re-run (all operations are idempotent).

Usage (from backend/ with venv active):
  python run_schema_updates.py
"""
from sqlalchemy import text
from app.core.database import SessionLocal

MIGRATIONS = [
    # ── logs: add log_date column ────────────────────────────────────────────
    (
        "Add log_date to logs",
        "ALTER TABLE logs ADD COLUMN IF NOT EXISTS log_date DATE",
    ),
    (
        "Backfill log_date from created_at",
        "UPDATE logs SET log_date = (created_at AT TIME ZONE 'UTC')::date WHERE log_date IS NULL",
    ),

    # ── gym_sets: add is_warmup ──────────────────────────────────────────────
    (
        "Add is_warmup to gym_sets",
        "ALTER TABLE gym_sets ADD COLUMN IF NOT EXISTS is_warmup BOOLEAN NOT NULL DEFAULT FALSE",
    ),

    # ── personal_records: add superseded_at for soft-delete ─────────────────
    (
        "Add superseded_at to personal_records",
        "ALTER TABLE personal_records ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ",
    ),

    # ── users: timezone, units_preference, prompt cache, synthesis cache ─────
    (
        "Add timezone to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone VARCHAR DEFAULT 'America/New_York'",
    ),
    (
        "Add units_preference to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS units_preference VARCHAR DEFAULT 'lbs'",
    ),
    (
        "Add last_prompt_text to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_prompt_text TEXT",
    ),
    (
        "Add last_prompt_date to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_prompt_date DATE",
    ),
    (
        "Add last_synthesis_text to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_synthesis_text TEXT",
    ),
    (
        "Add last_synthesis_week_start to users",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_synthesis_week_start DATE",
    ),

    # ── journal_entries: word_count ──────────────────────────────────────────
    (
        "Add word_count to journal_entries",
        "ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS word_count INTEGER DEFAULT 0",
    ),
    (
        "Backfill word_count for existing entries",
        r"""
        UPDATE journal_entries
        SET word_count = array_length(regexp_split_to_array(trim(content), '\s+'), 1)
        WHERE content IS NOT NULL AND trim(content) != ''
        """,
    ),

    # ── mindfulness_sessions: mood_delta ────────────────────────────────────
    (
        "Add mood_delta to mindfulness_sessions",
        "ALTER TABLE mindfulness_sessions ADD COLUMN IF NOT EXISTS mood_delta INTEGER",
    ),
    (
        "Backfill mood_delta for existing sessions",
        """
        UPDATE mindfulness_sessions
        SET mood_delta = feeling_after - feeling_before
        WHERE feeling_before IS NOT NULL AND feeling_after IS NOT NULL AND mood_delta IS NULL
        """,
    ),

    # ── reading_books table ──────────────────────────────────────────────────
    (
        "Create reading_books table",
        """
        CREATE TABLE IF NOT EXISTS reading_books (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id),
            title VARCHAR NOT NULL,
            author VARCHAR,
            open_library_id VARCHAR,
            cover_url VARCHAR,
            total_pages INTEGER,
            genre VARCHAR,
            status VARCHAR NOT NULL DEFAULT 'want',
            current_page INTEGER,
            started_at DATE,
            finished_at DATE,
            rating FLOAT,
            user_note TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
    ),

    # ── reading_sessions table ───────────────────────────────────────────────
    (
        "Create reading_sessions table",
        """
        CREATE TABLE IF NOT EXISTS reading_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id),
            book_id UUID NOT NULL REFERENCES reading_books(id) ON DELETE CASCADE,
            session_date DATE NOT NULL,
            pages_start INTEGER,
            pages_end INTEGER,
            pages_read INTEGER NOT NULL,
            duration_seconds INTEGER,
            notes TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
    ),

    # ── reading_goals table ──────────────────────────────────────────────────
    (
        "Create reading_goals table",
        """
        CREATE TABLE IF NOT EXISTS reading_goals (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id),
            year INTEGER NOT NULL,
            goal_books INTEGER NOT NULL,
            completed_at TIMESTAMPTZ,
            xp_awarded BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE(user_id, year)
        )
        """,
    ),

    # ── UNIQUE constraints ───────────────────────────────────────────────────
    # Will fail if duplicate rows exist — run after ensuring data is clean.
    (
        "UNIQUE constraint on mood_logs(user_id, log_date)",
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conname = 'uq_mood_logs_user_date'
            ) THEN
                ALTER TABLE mood_logs ADD CONSTRAINT uq_mood_logs_user_date UNIQUE (user_id, log_date);
            END IF;
        END$$
        """,
    ),
    (
        "UNIQUE constraint on journal_entries(user_id, entry_date)",
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conname = 'uq_journal_entries_user_date'
            ) THEN
                ALTER TABLE journal_entries ADD CONSTRAINT uq_journal_entries_user_date UNIQUE (user_id, entry_date);
            END IF;
        END$$
        """,
    ),
]

db = SessionLocal()
print(f"Running {len(MIGRATIONS)} migrations...\n")
for label, sql in MIGRATIONS:
    try:
        db.execute(text(sql.strip()))
        db.commit()
        print(f"  OK  {label}")
    except Exception as e:
        db.rollback()
        print(f"  ERR {label}: {e}")

db.close()
print("\nDone.")
