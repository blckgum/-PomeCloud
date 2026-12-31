"""Admin-only WeChat-style group chat endpoints with transparent server-side encryption at rest."""

import base64
import hashlib
import hmac
import os
import secrets
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import Field

from accounts import DB, ID, Input, user
from db import audit, check, now
from live import changing

router = APIRouter(prefix="/api/admin-chat")

_ENC_PREFIX = "senc1:"
_KEY_CACHE: dict[str, bytes] = {}


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64d(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _get_chat_key(request: Request | None = None) -> bytes:
    env_val = os.environ.get("HLY_CHAT_KEY", "").strip()
    if env_val:
        cache_id = "env:" + env_val[:12]
        if cache_id not in _KEY_CACHE:
            _KEY_CACHE[cache_id] = hashlib.sha256(env_val.encode("utf-8")).digest()
        return _KEY_CACHE[cache_id]

    key_file_env = os.environ.get("HLY_CHAT_KEY_FILE", "").strip()
    if key_file_env:
        kp = Path(key_file_env)
    elif Path("/etc/shiliuyun/chat.key").exists():
        kp = Path("/etc/shiliuyun/chat.key")
    elif Path("/etc/hongliuyun/chat.key").exists():
        kp = Path("/etc/hongliuyun/chat.key")
    elif request is not None and getattr(request.app.state, "root", None):
        kp = Path(request.app.state.root).parent / ".chat.key"
    else:
        kp = Path(__file__).resolve().parent / ".chat.key"

    cache_id = str(kp)
    if cache_id in _KEY_CACHE:
        return _KEY_CACHE[cache_id]

    if kp.exists():
        raw = kp.read_text(encoding="utf-8").strip()
        key = hashlib.sha256(raw.encode("utf-8")).digest()
    else:
        kp.parent.mkdir(parents=True, exist_ok=True)
        token = _b64e(secrets.token_bytes(32))
        kp.write_text(token + "\n", encoding="utf-8")
        try:
            os.chmod(kp, 0o600)
        except OSError:
            pass
        key = hashlib.sha256(token.encode("utf-8")).digest()
    _KEY_CACHE[cache_id] = key
    return key


def _subkeys(master: bytes) -> tuple[bytes, bytes]:
    enc_k = hmac.new(master, b"enc-v1", hashlib.sha256).digest()
    mac_k = hmac.new(master, b"mac-v1", hashlib.sha256).digest()
    return enc_k, mac_k


def _keystream(enc_k: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    ctr = 0
    while len(out) < length:
        out.extend(
            hmac.new(
                enc_k, nonce + ctr.to_bytes(8, "big"), hashlib.sha256
            ).digest()
        )
        ctr += 1
    return bytes(out[:length])


def encrypt_body(plain: str, master: bytes) -> str:
    data = plain.encode("utf-8")
    nonce = secrets.token_bytes(16)
    enc_k, mac_k = _subkeys(master)
    ks = _keystream(enc_k, nonce, len(data))
    ct = bytes(a ^ b for a, b in zip(data, ks))
    tag = hmac.new(mac_k, nonce + ct, hashlib.sha256).digest()
    return f"{_ENC_PREFIX}{_b64e(nonce)}:{_b64e(ct)}:{_b64e(tag)}"


def decrypt_body(stored: str, master: bytes) -> str:
    if not isinstance(stored, str) or not stored.startswith(_ENC_PREFIX):
        return stored
    parts = stored[len(_ENC_PREFIX) :].split(":")
    if len(parts) != 3:
        return "[密文格式异常]"
    try:
        nonce = _b64d(parts[0])
        ct = _b64d(parts[1])
        tag = _b64d(parts[2])
        enc_k, mac_k = _subkeys(master)
        expected = hmac.new(mac_k, nonce + ct, hashlib.sha256).digest()
        if not hmac.compare_digest(tag, expected):
            return "[密文校验失败]"
        ks = _keystream(enc_k, nonce, len(ct))
        return bytes(a ^ b for a, b in zip(ct, ks)).decode("utf-8")
    except Exception:
        return "[解密失败]"


def admin_only(me=Depends(user)):
    check(me["role"] == "admin", "仅管理员可访问管理员群聊")
    return me


Admin = Annotated[dict, Depends(admin_only)]


class ChatMessageIn(Input):
    body: str = Field(min_length=1, max_length=12000)


def _format_row(row, master: bytes):
    d = dict(row)
    d["deleted"] = bool(d["deleted"])
    if d["deleted"]:
        d["body"] = ""
    else:
        d["body"] = decrypt_body(d["body"], master)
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
    request: Request,
    db: DB,
    me: Admin,
    before: ID | None = None,
    after: ID | None = None,
    limit: int = Query(50, ge=1, le=100),
):
    master = _get_chat_key(request)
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
            "messages": [_format_row(r, master) for r in rows],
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
    items = [_format_row(r, master) for r in reversed(rows[:limit])]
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
    master = _get_chat_key(request)
    cipher = encrypt_body(text, master)
    with changing(db, request) as events:
        ts = now()
        mid = db.execute(
            "INSERT INTO admin_chat_messages(sender,body,created,deleted) VALUES(?,?,?,0)",
            (me["id"], cipher, ts),
        ).lastrowid
        audit(db, me["id"], "sync_put", mid)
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
    return _format_row(row, master)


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
        audit(db, me["id"], "sync_del", mid)
        admin_ids = [
            r[0]
            for r in db.execute(
                "SELECT id FROM users WHERE role='admin' AND active=1"
            ).fetchall()
        ]
        events.views.update(admin_ids)
    return {"ok": True}
