from __future__ import annotations

import sqlite3
import statistics
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

DB_PATH = Path(__file__).resolve().parent / "voice_flow.db"

# Exclude cold-start / model download runs (e.g. > 15s) from rolling latency metric
COLD_START_OUTLIER_MS = 15000.0


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transcripts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                raw_text TEXT NOT NULL,
                polished_text TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'casual',
                duration_ms INTEGER NOT NULL DEFAULT 0,
                processing_time_ms REAL NOT NULL DEFAULT 0,
                word_count INTEGER NOT NULL DEFAULT 0,
                wpm REAL NOT NULL DEFAULT 0,
                engine_used TEXT NOT NULL DEFAULT 'local',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS dictionary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                word TEXT NOT NULL UNIQUE,
                replacement TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'tech',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        count = conn.execute("SELECT COUNT(*) FROM dictionary").fetchone()[0]
        if count == 0:
            now = datetime.now(timezone.utc).isoformat()
            defaults = [
                ("voice flow", "voice-flow", "product"),
                ("fast api", "FastAPI", "tech"),
                ("type script", "TypeScript", "tech"),
                ("tail wind", "Tailwind CSS", "tech"),
                ("next js", "Next.js", "tech"),
                ("framer motion", "Framer Motion", "tech"),
                ("mlx whisper", "mlx-whisper", "tech"),
                ("wispr flow", "Wispr Flow", "product"),
            ]
            conn.executemany(
                "INSERT OR IGNORE INTO dictionary (word, replacement, category, created_at) VALUES (?, ?, ?, ?)",
                [(w, r, c, now) for w, r, c in defaults],
            )
        conn.commit()


def get_setting(key: str, default: str = "") -> str:
    with _connect() as conn:
        row = conn.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
    return str(row["value"]) if row else default


def set_setting(key: str, value: str) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value = excluded.value,
                updated_at = excluded.updated_at
            """,
            (key, value, now),
        )
        conn.commit()


def mask_secret(secret: str) -> str:
    s = (secret or "").strip()
    if not s:
        return ""
    if len(s) <= 8:
        return "•" * len(s)
    return f"{s[:4]}{'•' * 12}{s[-4:]}"


def get_engine_settings() -> dict[str, Any]:
    engine_mode = get_setting("transcription_engine", "local")
    if engine_mode not in ("local", "groq"):
        engine_mode = "local"
    groq_key = get_setting("groq_api_key", "")
    language = get_setting("language", "auto") or "auto"
    return {
        "transcription_engine": engine_mode,
        "has_groq_key": bool(groq_key.strip()),
        "groq_key_masked": mask_secret(groq_key),
        "language": language,
    }


def save_transcript(
    raw_text: str,
    polished_text: str,
    mode: str,
    duration_ms: int,
    processing_time_ms: float,
    engine_used: str,
) -> dict[str, Any]:
    words = len([w for w in polished_text.split() if w.strip()])
    if duration_ms > 0:
        wpm = round((words / (duration_ms / 60000.0)), 1)
    else:
        wpm = 0.0
    created_at = datetime.now(timezone.utc).isoformat()

    with _connect() as conn:
        cursor = conn.execute(
            """
            INSERT INTO transcripts
            (raw_text, polished_text, mode, duration_ms, processing_time_ms, word_count, wpm, engine_used, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                raw_text,
                polished_text,
                mode,
                int(duration_ms),
                round(float(processing_time_ms), 2),
                words,
                wpm,
                engine_used,
                created_at,
            ),
        )
        conn.commit()
        row_id = cursor.lastrowid

    return {
        "id": row_id,
        "raw_text": raw_text,
        "polished_text": polished_text,
        "mode": mode,
        "duration_ms": int(duration_ms),
        "processing_time_ms": round(float(processing_time_ms), 2),
        "word_count": words,
        "wpm": wpm,
        "engine_used": engine_used,
        "created_at": created_at,
    }


def get_history(query: Optional[str] = None, limit: int = 100) -> list[dict[str, Any]]:
    with _connect() as conn:
        if query and query.strip():
            like_q = f"%{query.strip()}%"
            rows = conn.execute(
                """
                SELECT * FROM transcripts
                WHERE raw_text LIKE ? OR polished_text LIKE ? OR mode LIKE ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (like_q, like_q, like_q, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM transcripts ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
    return [dict(row) for row in rows]


def delete_transcript(transcript_id: int) -> bool:
    with _connect() as conn:
        cursor = conn.execute("DELETE FROM transcripts WHERE id = ?", (transcript_id,))
        conn.commit()
        return cursor.rowcount > 0


def get_stats() -> dict[str, Any]:
    with _connect() as conn:
        row = conn.execute(
            """
            SELECT
                COUNT(*) AS total_transcripts,
                COALESCE(SUM(word_count), 0) AS total_words,
                COALESCE(SUM(duration_ms), 0) AS total_duration_ms,
                COALESCE(AVG(NULLIF(wpm, 0)), 0) AS avg_wpm
            FROM transcripts
            """
        ).fetchone()

        recent_rows = conn.execute(
            """
            SELECT processing_time_ms FROM transcripts
            WHERE processing_time_ms > 0 AND processing_time_ms < ?
            ORDER BY id DESC
            LIMIT 5
            """,
            (COLD_START_OUTLIER_MS,),
        ).fetchall()

        if recent_rows:
            samples = [float(r["processing_time_ms"]) for r in recent_rows]
            latency_ms = round(float(statistics.median(samples)), 1)
        else:
            latency_ms = 0.0

    total_words = int(row["total_words"])
    typing_mins = total_words / 40.0
    dictation_mins = float(row["total_duration_ms"]) / 60000.0
    time_saved_mins = max(0.0, round(typing_mins - dictation_mins, 1))
    return {
        "total_transcripts": int(row["total_transcripts"]),
        "total_words": total_words,
        "total_duration_ms": int(row["total_duration_ms"]),
        "time_saved_mins": time_saved_mins,
        "avg_wpm": round(float(row["avg_wpm"]), 1),
        "avg_latency_ms": latency_ms,
    }


def get_dictionary() -> list[dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM dictionary ORDER BY LOWER(replacement) ASC"
        ).fetchall()
    return [dict(row) for row in rows]


def add_dictionary_entry(word: str, replacement: str, category: str = "tech") -> dict[str, Any]:
    clean_word = word.strip()
    clean_replacement = replacement.strip() or clean_word
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO dictionary (word, replacement, category, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(word) DO UPDATE SET
                replacement = excluded.replacement,
                category = excluded.category
            """,
            (clean_word.lower(), clean_replacement, category.strip() or "tech", now),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM dictionary WHERE word = ?", (clean_word.lower(),)
        ).fetchone()
    return dict(row)


def delete_dictionary_entry(entry_id: int) -> bool:
    with _connect() as conn:
        cursor = conn.execute("DELETE FROM dictionary WHERE id = ?", (entry_id,))
        conn.commit()
        return cursor.rowcount > 0
