import os
import sqlite3
from contextlib import contextmanager


@contextmanager
def connect():
    db = sqlite3.connect(os.getenv("DB", "reviews.db"))
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


with connect() as db:
    db.execute(
        "CREATE TABLE IF NOT EXISTS syncs "
        "(id INTEGER PRIMARY KEY, project TEXT, source TEXT, date TEXT, error TEXT, total INTEGER)"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS reviews "
        "(project TEXT, source TEXT, id TEXT, author TEXT, text TEXT, rating REAL, date TEXT, sync_id INTEGER, "
        "PRIMARY KEY (project, source, id))"
    )


def save(project, source, date, error, total, reviews):
    with connect() as db:
        sync_id = db.execute(
            "INSERT INTO syncs (project, source, date, error, total) VALUES (?, ?, ?, ?, ?)",
            (project, source, date, error, total),
        ).lastrowid
        db.executemany(
            "INSERT INTO reviews VALUES (:project, :source, :id, :author, :text, :rating, :date, :sync_id) "
            "ON CONFLICT (project, source, id) DO UPDATE SET "
            "author = excluded.author, text = excluded.text, rating = excluded.rating, date = excluded.date",
            [{**item, "project": project, "source": source, "sync_id": sync_id} for item in reviews],
        )


def reviews(project, source):
    with connect() as db:
        sync = db.execute(
            "SELECT total FROM syncs WHERE project = ? AND source = ? AND error IS NULL ORDER BY id DESC LIMIT 1",
            (project, source),
        ).fetchone()
        rows = db.execute(
            "SELECT id, author, text, rating, date FROM reviews WHERE project = ? AND source = ? ORDER BY date DESC",
            (project, source),
        ).fetchall()
    return {
        "source": source,
        "total": sync["total"] if sync else None,
        "reviews": [dict(row) for row in rows],
    }


def stats(project, sources):
    result = {"project": project, "reviews": 0, "last_sync": None, "sources": {}}
    with connect() as db:
        for source in sources:
            row = db.execute(
                "SELECT COUNT(*) AS reviews, ROUND(AVG(rating), 2) AS rating, MAX(date) AS last_review "
                "FROM reviews WHERE project = ? AND source = ?",
                (project, source),
            ).fetchone()
            sync = db.execute(
                "SELECT date, error FROM syncs WHERE project = ? AND source = ? ORDER BY id DESC LIMIT 1",
                (project, source),
            ).fetchone()
            result["sources"][source] = {
                **row,
                "last_sync": sync["date"] if sync else None,
                "error": sync["error"] if sync else None,
            }
            result["reviews"] += row["reviews"]
            if sync and (result["last_sync"] is None or sync["date"] > result["last_sync"]):
                result["last_sync"] = sync["date"]
    return result


def logs(project):
    with connect() as db:
        syncs = db.execute(
            "SELECT id, date, source, error, total FROM syncs WHERE project = ? ORDER BY id DESC LIMIT 100",
            (project,),
        ).fetchall()
        result = []
        for sync in syncs:
            rows = db.execute(
                "SELECT id, author, text, rating, date FROM reviews WHERE sync_id = ? ORDER BY date DESC",
                (sync["id"],),
            ).fetchall()
            result.append({
                "date": sync["date"],
                "source": sync["source"],
                "error": sync["error"],
                "total": sync["total"],
                "new": [dict(row) for row in rows],
            })
    return {"project": project, "logs": result}
