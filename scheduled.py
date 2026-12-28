"""Publish persistent queued articles through the ordinary delivery transaction."""

import json
import logging
from contextlib import closing
from datetime import datetime, timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import APIRouter, HTTPException, Request
from pydantic import Field, ValidationError

from accounts import DB, ID, PUBLIC, Publisher, Staff, User, serialize_user
from db import audit, check, connect, now, write
from live import deliver
from media import cleanup
from publishing import Article, can_publish_kind, publish, validate_audience

router = APIRouter(prefix="/api/scheduled-posts")


class ScheduledArticle(Article):
    publish_at: int = Field(gt=0, lt=4102444800)


@router.post("", status_code=201)
def schedule(payload: ScheduledArticle, db: DB, me: User):
    check(can_publish_kind(me, payload.kind), "当前账号无发布此类内容的权限")
    with write(db):
        check(payload.publish_at > now(), "发布时间需晚于当前时间", 422)
        check(
            payload.deadline is None or payload.deadline > payload.publish_at,
            "截止时间需晚于定时发布时间",
            422,
        )
        validate_audience(db, me, payload)
        waiting = db.execute(
            "SELECT count(*) FROM scheduled_posts WHERE author=? AND post IS NULL AND error IS NULL",
            (me["id"],),
        ).fetchone()[0]
        check(waiting < 30, "已有 30 条待发布任务，请先取消不需要的任务", 409)
        ident = db.execute(
            "INSERT INTO scheduled_posts(author,due,title,kind,payload) VALUES(?,?,?,?,?)",
            (
                me["id"],
                payload.publish_at,
                payload.title.strip(),
                payload.kind,
                payload.model_dump_json(exclude={"publish_at"}),
            ),
        ).lastrowid
        for item in payload.media:
            linked = db.execute(
                """INSERT OR IGNORE INTO scheduled_media(media,schedule)
                SELECT id,? FROM media WHERE id=? AND owner=? AND post IS NULL""",
                (ident, item, me["id"]),
            )
            check(linked.rowcount, "附件无效或已使用", 422)
        audit(db, me["id"], "schedule_post", ident)
    return {"id": ident, "publish_at": payload.publish_at}


@router.get("")
def scheduled_posts(db: DB, me: User):
    check(
        me["role"] in ("teacher", "admin")
        or me["perms"].get("publish")
        or me["perms"].get("notify_individual"),
        "无权查看定时发布",
    )
    return [
        dict(row)
        for row in db.execute(
            """SELECT s.id,s.due,coalesce(p.title,s.title) AS title,s.kind,s.post,s.error
            FROM scheduled_posts s LEFT JOIN posts p ON p.id=s.post
            WHERE s.author=? AND (s.post IS NULL OR p.deleted=0)
            ORDER BY s.post IS NOT NULL, s.error IS NOT NULL, s.id DESC LIMIT 100""",
            (me["id"],),
        )
    ]


def discard_attachments(db, ident):
    files = db.execute(
        "DELETE FROM scheduled_media WHERE schedule=? RETURNING media", (ident,)
    ).fetchall()
    removed = []
    for (media_id,) in files:
        row = db.execute(
            "DELETE FROM media WHERE id=? AND post IS NULL RETURNING id,backend,poster",
            (media_id,),
        ).fetchone()
        if row:
            db.execute("INSERT INTO media_cleanup VALUES(?,?,?)", tuple(row))
            removed.append(media_id)
    return removed


@router.get("/{ident}")
def get_scheduled_post(ident: ID, db: DB, me: User):
    check(
        me["role"] in ("teacher", "admin") or me["perms"].get("publish"),
        "无权查看定时发布",
    )
    row = db.execute(
        """SELECT id,due,title,kind,post,error,payload
        FROM scheduled_posts WHERE id=? AND author=?""",
        (ident, me["id"]),
    ).fetchone()
    check(row, "定时发布记录不存在", 404)
    data = dict(row)
    try:
        data["payload"] = json.loads(data["payload"]) if data["payload"] else {}
    except Exception:
        data["payload"] = {}
    return data


@router.patch("/{ident}")
def edit_scheduled_post(ident: ID, payload: ScheduledArticle, db: DB, me: User):
    check(can_publish_kind(me, payload.kind), "当前账号无发布此类内容的权限")
    with write(db):
        task = db.execute(
            "SELECT id,post,error FROM scheduled_posts WHERE id=? AND author=?",
            (ident, me["id"]),
        ).fetchone()
        check(task, "定时发布记录不存在", 404)
        check(task["post"] is None and task["error"] is None, "仅待发布任务可编辑", 409)
        check(payload.publish_at > now(), "发布时间需晚于当前时间", 422)
        check(
            payload.deadline is None or payload.deadline > payload.publish_at,
            "截止时间需晚于定时发布时间",
            422,
        )
        validate_audience(db, me, payload)
        db.execute("DELETE FROM scheduled_media WHERE schedule=?", (ident,))
        for item in payload.media:
            linked = db.execute(
                """INSERT OR IGNORE INTO scheduled_media(media,schedule)
                SELECT id,? FROM media WHERE id=? AND owner=? AND post IS NULL""",
                (ident, item, me["id"]),
            )
            check(linked.rowcount, "附件无效或已使用", 422)
        db.execute(
            "UPDATE scheduled_posts SET due=?,title=?,kind=?,payload=? WHERE id=?",
            (
                payload.publish_at,
                payload.title.strip(),
                payload.kind,
                payload.model_dump_json(exclude={"publish_at"}),
                ident,
            ),
        )
        audit(db, me["id"], "edit_scheduled_post", ident)
    return {"id": ident, "publish_at": payload.publish_at}


@router.delete("/{ident}")
def cancel(ident: ID, request: Request, db: DB, me: User):
    check(
        me["role"] in ("teacher", "admin")
        or me["perms"].get("publish")
        or me["perms"].get("notify_individual"),
        "无权取消定时发布",
    )
    with write(db):
        task = db.execute(
            "SELECT 1 FROM scheduled_posts WHERE id=? AND author=? AND post IS NULL",
            (ident, me["id"]),
        ).fetchone()
        check(task, "任务不存在或已发布", 404)
        files = discard_attachments(db, ident)
        db.execute("DELETE FROM scheduled_posts WHERE id=?", (ident,))
        audit(db, me["id"], "cancel_scheduled_post", ident)
    for media_id in files:
        cleanup(db, request.app.state.storage, media_id)
    return {"ok": True}


def publish_due(state):
    with closing(connect(state.root)) as db:
        due = db.execute(
            """SELECT id FROM scheduled_posts WHERE post IS NULL AND error IS NULL AND due<=?
            ORDER BY due,id LIMIT 30""",
            (now(),),
        ).fetchall()
        for (ident,) in due:
            try:
                with deliver(db, state) as events:
                    task = db.execute(
                        """SELECT * FROM scheduled_posts
                        WHERE id=? AND post IS NULL AND error IS NULL""",
                        (ident,),
                    ).fetchone()
                    if not task:
                        continue
                    author = db.execute(
                        f"SELECT {PUBLIC} FROM users WHERE id=? AND active AND must_change=0",
                        (task["author"],),
                    ).fetchone()
                    check(author, "发布账号已停用或需要修改密码")
                    post = Article.model_validate_json(task["payload"])
                    db.execute("DELETE FROM scheduled_media WHERE schedule=?", (ident,))
                    result = publish(db, serialize_user(author), post, events)
                    db.execute(
                        "UPDATE scheduled_posts SET post=?,payload='' WHERE id=?",
                        (result["id"], ident),
                    )
            except (HTTPException, ValidationError) as exc:
                message = (
                    exc.detail
                    if isinstance(exc, HTTPException)
                    else "内容已失效，请检查截止时间并重新安排"
                )
                with write(db):
                    failed = db.execute(
                        """UPDATE scheduled_posts SET error=?,payload=''
                        WHERE id=? AND post IS NULL AND error IS NULL""",
                        (message, ident),
                    )
                    files = discard_attachments(db, ident) if failed.rowcount else []
                for media_id in files:
                    cleanup(db, state.storage, media_id)
            except Exception:
                logging.exception("定时发布任务 %s 执行失败，下次重试", ident)


def start(state):
    scheduler = AsyncIOScheduler(timezone=timezone.utc)
    scheduler.add_job(
        publish_due,
        "interval",
        seconds=5,
        args=(state,),
        coalesce=True,
        max_instances=1,
        next_run_time=datetime.now(timezone.utc),
    )
    scheduler.start()
    return scheduler
