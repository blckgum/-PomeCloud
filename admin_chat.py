"""Admin-only WeChat-style group chat endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import Field

from accounts import DB, ID, Input, user
from db import audit, check, now
from live import changing

router = APIRouter(prefix="/api/admin-chat")


def admin_only(me=Depends(user)):
    check(me["role"] == "admin", "仅管理员可访问管理员群聊")
    return me


Admin = Annotated[dict, Depends(admin_only)]


class ChatMessageIn(Input):
    body: str = Field(min_length=1, max_length=2000)


def _format_row(row):
    d = dict(row)
    d["deleted"] = bool(d["deleted"])
    if d["deleted"]:
        d["body"] = ""
    return d


def _admin_members(db):
    return [
        dict(r)
        for r in db.execute(
            "SELECT id,username,name FROM users WHERE role='admin' AND active=1 ORDER BY id"
        ).fetchall()
    ]


@router.get("/messages")
def list_messages(
    db: DB,
    me: Admin,
    before: ID | None = None,
    after: ID | None = None,
    limit: int = Query(50, ge=1, le=100),
):
    members = _admin_members(db)
    if after is not None:
        rows = db.execute(
            """SELECT m.id,m.sender,u.name AS sender_name,u.username AS sender_username,m.body,m.created,m.deleted
               FROM admin_chat_messages m JOIN users u ON u.id=m.sender
               WHERE m.id>? ORDER BY m.id ASC LIMIT ?""",
            (after, limit),
        ).fetchall()
        recalled_ids = [
            r[0]
            for r in db.execute(
                "SELECT id FROM admin_chat_messages WHERE deleted=1 AND id<=? ORDER BY id DESC LIMIT 100",
                (after,),
            ).fetchall()
        ]
        return {
            "messages": [_format_row(r) for r in rows],
            "recalled_ids": recalled_ids,
            "members": members,
            "has_more": False,
        }

    if before is not None:
        rows = db.execute(
            """SELECT m.id,m.sender,u.name AS sender_name,u.username AS sender_username,m.body,m.created,m.deleted
               FROM admin_chat_messages m JOIN users u ON u.id=m.sender
               WHERE m.id<? ORDER BY m.id DESC LIMIT ?""",
            (before, limit + 1),
        ).fetchall()
    else:
        rows = db.execute(
            """SELECT m.id,m.sender,u.name AS sender_name,u.username AS sender_username,m.body,m.created,m.deleted
               FROM admin_chat_messages m JOIN users u ON u.id=m.sender
               ORDER BY m.id DESC LIMIT ?""",
            (limit + 1,),
        ).fetchall()

    has_more = len(rows) > limit
    items = [_format_row(r) for r in reversed(rows[:limit])]
    return {
        "messages": items,
        "recalled_ids": [],
        "members": members,
        "has_more": has_more,
    }


@router.post("/messages", status_code=201)
def send_message(payload: ChatMessageIn, request: Request, db: DB, me: Admin):
    text = payload.body.strip()
    check(text, "消息内容不能为空", 422)
    with changing(db, request) as events:
        ts = now()
        mid = db.execute(
            "INSERT INTO admin_chat_messages(sender,body,created,deleted) VALUES(?,?,?,0)",
            (me["id"], text, ts),
        ).lastrowid
        audit(db, me["id"], "admin_chat", mid)
        admin_ids = [
            r[0]
            for r in db.execute(
                "SELECT id FROM users WHERE role='admin' AND active=1"
            ).fetchall()
        ]
        events.views.update(admin_ids)
        row = db.execute(
            """SELECT m.id,m.sender,u.name AS sender_name,u.username AS sender_username,m.body,m.created,m.deleted
               FROM admin_chat_messages m JOIN users u ON u.id=m.sender WHERE m.id=?""",
            (mid,),
        ).fetchone()
    return _format_row(row)


@router.delete("/messages/{mid}")
def recall_message(mid: ID, request: Request, db: DB, me: Admin):
    with changing(db, request) as events:
        row = db.execute(
            "SELECT id,sender,deleted FROM admin_chat_messages WHERE id=?",
            (mid,),
        ).fetchone()
        check(row and not row["deleted"], "消息不存在或已撤回", 404)
        check(row["sender"] == me["id"], "仅可撤回自己发送的消息")
        db.execute(
            "UPDATE admin_chat_messages SET deleted=1, body='' WHERE id=?",
            (mid,),
        )
        audit(db, me["id"], "recall_admin_chat", mid)
        admin_ids = [
            r[0]
            for r in db.execute(
                "SELECT id FROM users WHERE role='admin' AND active=1"
            ).fetchall()
        ]
        events.views.update(admin_ids)
    return {"ok": True}
