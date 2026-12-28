"""SQLite store. Each HTTP request owns its connection."""

import hashlib
import json
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

from fastapi import HTTPException, Request

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
 name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','teacher','student')),
 grade TEXT NOT NULL DEFAULT '', room TEXT NOT NULL DEFAULT '',
 manager INTEGER NOT NULL DEFAULT 0, password TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS roster ON users(role,active,grade,room);
CREATE TABLE IF NOT EXISTS sessions(
 digest TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users, expires INTEGER NOT NULL,
 revoked_reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS session_uid ON sessions(uid);
CREATE TABLE IF NOT EXISTS failures(key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS throttle ON failures(key,at);
CREATE TABLE IF NOT EXISTS posts(
 id INTEGER PRIMARY KEY, author INTEGER NOT NULL REFERENCES users,
 kind TEXT NOT NULL, title TEXT NOT NULL, subtitle TEXT NOT NULL, body TEXT NOT NULL,
 questions TEXT NOT NULL, audience TEXT NOT NULL, created INTEGER NOT NULL, deadline INTEGER,
 total INTEGER NOT NULL, reads INTEGER NOT NULL DEFAULT 0, submitted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS publications ON posts(author,id DESC);
CREATE INDEX IF NOT EXISTS categories ON posts(kind,id DESC);
CREATE TABLE IF NOT EXISTS recipients(
 post INTEGER REFERENCES posts, uid INTEGER REFERENCES users, read_at INTEGER,
 answers TEXT, sent_at INTEGER, PRIMARY KEY(post,uid)
);
CREATE INDEX IF NOT EXISTS inbox ON recipients(uid,post DESC,read_at,sent_at);
CREATE TABLE IF NOT EXISTS feedback(
 id INTEGER PRIMARY KEY, student INTEGER NOT NULL REFERENCES users, teacher INTEGER NOT NULL REFERENCES users,
 title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
 reply_post INTEGER UNIQUE REFERENCES posts
);
CREATE INDEX IF NOT EXISTS feedback_student ON feedback(student,created DESC);
CREATE INDEX IF NOT EXISTS feedback_teacher ON feedback(teacher,reply_post,id DESC);
CREATE TABLE IF NOT EXISTS media(
 id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users, type TEXT NOT NULL,
 created INTEGER NOT NULL, post INTEGER REFERENCES posts,
 backend TEXT NOT NULL DEFAULT 'local', poster INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS media_cleanup(
 id TEXT PRIMARY KEY, backend TEXT NOT NULL, poster INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attachments ON media(post);
CREATE TABLE IF NOT EXISTS scheduled_posts(
 id INTEGER PRIMARY KEY AUTOINCREMENT, author INTEGER NOT NULL REFERENCES users,
 due INTEGER NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
 post INTEGER REFERENCES posts, error TEXT
);
CREATE INDEX IF NOT EXISTS scheduled_due ON scheduled_posts(due,id) WHERE post IS NULL AND error IS NULL;
CREATE INDEX IF NOT EXISTS scheduled_author ON scheduled_posts(author,id DESC);
CREATE TABLE IF NOT EXISTS scheduled_media(
 media TEXT PRIMARY KEY REFERENCES media(id),
 schedule INTEGER NOT NULL REFERENCES scheduled_posts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS scheduled_media_job ON scheduled_media(schedule);
CREATE TABLE IF NOT EXISTS push_subscriptions(
 uid INTEGER PRIMARY KEY REFERENCES users, topic TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS push_queue(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 uid INTEGER NOT NULL REFERENCES push_subscriptions(uid) ON DELETE CASCADE,
 created INTEGER NOT NULL, due INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_due ON push_queue(due,id);
CREATE INDEX IF NOT EXISTS push_uid ON push_queue(uid);
CREATE TRIGGER IF NOT EXISTS unsubscribe_on_disable AFTER UPDATE OF active,password ON users
 WHEN NEW.active=0 OR (NEW.must_change=1 AND OLD.password<>NEW.password)
 BEGIN DELETE FROM push_subscriptions WHERE uid=NEW.id; END;
CREATE TABLE IF NOT EXISTS audit(
 id INTEGER PRIMARY KEY, actor INTEGER REFERENCES users, action TEXT NOT NULL,
 subject TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS anti_addiction_config(
 id INTEGER PRIMARY KEY CHECK(id=1),
 enabled INTEGER NOT NULL DEFAULT 1,
 daily_limit_minutes INTEGER NOT NULL DEFAULT 30,
 weekday_windows TEXT NOT NULL DEFAULT '[{"start":"12:00","end":"13:30"},{"start":"17:30","end":"21:00"}]',
 weekend_all_day INTEGER NOT NULL DEFAULT 1,
 updated INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS student_usage_daily(
 uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day TEXT NOT NULL,
 weather_sec INTEGER NOT NULL DEFAULT 0,
 news_sec INTEGER NOT NULL DEFAULT 0,
 last_beat INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(uid, day)
);
CREATE INDEX IF NOT EXISTS student_usage_day ON student_usage_daily(day, uid);
CREATE TABLE IF NOT EXISTS admin_chat_messages(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 sender INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 created INTEGER NOT NULL,
 deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS admin_chat_id ON admin_chat_messages(id DESC);
CREATE TABLE IF NOT EXISTS calendar_events(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 event_date TEXT NOT NULL,
 end_date TEXT NOT NULL DEFAULT '',
 event_time TEXT NOT NULL DEFAULT '',
 kind TEXT NOT NULL DEFAULT 'activity',
 location TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '',
 scope_mode TEXT NOT NULL DEFAULT 'all',
 scope_grade TEXT NOT NULL DEFAULT '',
 scope_room TEXT NOT NULL DEFAULT '',
 scope_label TEXT NOT NULL DEFAULT '',
 author INTEGER NOT NULL REFERENCES users,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS calendar_date ON calendar_events(event_date, id);
CREATE TABLE IF NOT EXISTS feedback_replies(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 feedback_id INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
 sender INTEGER NOT NULL REFERENCES users(id),
 body TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_replies_fid ON feedback_replies(feedback_id, id ASC);
"""


def now():
    return int(time.time())


def connect(root):
    db = sqlite3.connect(
        Path(root) / "school.sqlite3",
        timeout=8,
        check_same_thread=False,
        isolation_level=None,
    )
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute(
        "ATTACH DATABASE ? AS vault", (str(Path(root) / "private" / "admins.sqlite3"),)
    )
    return db


def init(root):
    root = Path(root)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    (root / "private").mkdir(mode=0o700, exist_ok=True)
    (root / "media").mkdir(mode=0o700, exist_ok=True)
    (root / "avatars").mkdir(mode=0o700, exist_ok=True)
    db = connect(root)
    try:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA)
        # Existing installations store all media on disk and have no posters.
        with write(db):
            db.execute("""CREATE TABLE IF NOT EXISTS vault.admins(
                username TEXT PRIMARY KEY COLLATE NOCASE, verifier TEXT)""")
            # Upgrade legacy admin records without storing a second active verifier.
            db.execute("""INSERT INTO vault.admins(username,verifier)
                        SELECT username,password FROM users WHERE role='admin' AND password<>''""")
            db.execute("""UPDATE users SET password='',must_change=0
                        WHERE role='admin' AND password<>''""")
            if db.execute("""SELECT 1 FROM users u LEFT JOIN vault.admins v
                ON v.username=u.username WHERE u.role='admin' AND u.active
                AND v.verifier IS NULL""").fetchone():
                raise RuntimeError("管理员凭据缺失，请恢复配套的 data/private 备份")
            additions = {
                "sessions": {"revoked_reason": "TEXT NOT NULL DEFAULT ''"},
                "feedback": {"deleted": "INTEGER NOT NULL DEFAULT 0"},
                "media": {
                    "backend": "TEXT NOT NULL DEFAULT 'local'",
                    "poster": "INTEGER NOT NULL DEFAULT 0",
                },
                "users": {
                    "department": "TEXT NOT NULL DEFAULT ''",
                    "titles": "TEXT NOT NULL DEFAULT '[]'",
                    "perms": "TEXT NOT NULL DEFAULT '{}'",
                    "duty": "TEXT NOT NULL DEFAULT ''",
                    "avatar": "TEXT NOT NULL DEFAULT ''",
                    "recovery_at": "INTEGER",
                },
                "posts": {
                    "review_status": "TEXT NOT NULL DEFAULT 'approved'",
                    "audience_mode": "TEXT NOT NULL DEFAULT ''",
                    "updated": "INTEGER",
                    "public": "INTEGER NOT NULL DEFAULT 0",
                    "deleted": "INTEGER NOT NULL DEFAULT 0",
                    "revision": "INTEGER NOT NULL DEFAULT 1",
                },
                "calendar_events": {
                    "event_time": "TEXT NOT NULL DEFAULT ''",
                    "scope_mode": "TEXT NOT NULL DEFAULT 'all'",
                    "scope_grade": "TEXT NOT NULL DEFAULT ''",
                    "scope_room": "TEXT NOT NULL DEFAULT ''",
                    "scope_label": "TEXT NOT NULL DEFAULT ''",
                },
            }
            for table, columns in additions.items():
                existing = {
                    r["name"] for r in db.execute(f"PRAGMA table_info({table})")
                }
                for key, decl in columns.items():
                    if key not in existing:
                        db.execute(f"ALTER TABLE {table} ADD COLUMN {key} {decl}")
            db.execute(
                "CREATE INDEX IF NOT EXISTS visitor_news ON posts(public,kind,deleted,id DESC)"
            )
            db.execute("""CREATE TRIGGER IF NOT EXISTS clear_recovery AFTER UPDATE OF password ON users
                BEGIN UPDATE users SET recovery_at=NULL WHERE id=NEW.id; END;""")
            db.execute("INSERT OR IGNORE INTO anti_addiction_config(id) VALUES(1)")
            db.execute(
                "UPDATE users SET department='新疆籍学生自管会' WHERE department='新疆籍学生联合会'"
            )
    finally:
        db.close()


def connection(request: Request):
    db = connect(request.app.state.root)
    try:
        yield db
    finally:
        db.close()


@contextmanager
def write(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.commit()
    except BaseException:
        db.rollback()
        raise


def check(condition, message="无权操作", status=403):
    if not condition:
        raise HTTPException(status, message)


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def password_hash(value, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(
        value.encode(),
        salt=bytes.fromhex(salt),
        n=2**15,
        r=8,
        p=3,
        maxmem=64 * 1024 * 1024,
    )
    return salt + ":" + digest.hex()


def matches(value, encoded):
    return secrets.compare_digest(password_hash(value, encoded.split(":")[0]), encoded)


def audit(db, actor, action, subject):
    db.execute(
        "INSERT INTO audit(actor,action,subject,created) VALUES(?,?,?,?)",
        (actor, action, str(subject), now()),
    )
