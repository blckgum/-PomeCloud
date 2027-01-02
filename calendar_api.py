"""Campus calendar events API. Staff/publishers manage scoped events; students add personal todos."""

import calendar
import re
from datetime import date
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field, field_validator

from accounts import DB, ID, User
from db import audit, check, now, write
from publishing import eff_scope, user_perms

router = APIRouter(prefix="/api/calendar")

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MONTH_RE = re.compile(r"^\d{4}-\d{2}$")
TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


def _parse_date(value: str) -> date:
    if not DATE_RE.match(value):
        raise ValueError("日期格式应为 YYYY-MM-DD")
    return date.fromisoformat(value)


class CalendarEventIn(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    event_date: str
    end_date: str = ""
    event_time: str = ""
    kind: Literal["activity", "exam", "holiday", "meeting"] = "activity"
    location: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=200)
    scope_mode: Literal["all", "grade", "class", "teachers", "admins", "self"] = "self"
    scope_grade: str = Field(default="", max_length=20)
    scope_room: str = Field(default="", max_length=20)

    @field_validator(
        "title",
        "location",
        "note",
        "event_date",
        "end_date",
        "event_time",
        "scope_grade",
        "scope_room",
        mode="before",
    )
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("event_date")
    @classmethod
    def _check_start(cls, v):
        _parse_date(v)
        return v

    @field_validator("end_date")
    @classmethod
    def _check_end(cls, v, info):
        if not v:
            return ""
        end = _parse_date(v)
        start_raw = info.data.get("event_date")
        if start_raw and end < _parse_date(start_raw):
            raise ValueError("结束日期不能早于开始日期")
        return v

    @field_validator("event_time")
    @classmethod
    def _check_time(cls, v):
        if not v:
            return ""
        if not TIME_RE.match(v):
            raise ValueError("时间格式应为 HH:MM")
        return v


def _can_publish_calendar(me):
    return me["role"] == "admin" or bool(me.get("perms", {}).get("publish_calendar"))


def _resolve_calendar_scope(me, payload: CalendarEventIn):
    if not _can_publish_calendar(me):
        check(
            payload.scope_mode == "self",
            "无权发布公开待办，仅可添加仅自己可见的个人待办",
        )
        return ("self", "", "", "仅自己可见")
    mode = payload.scope_mode
    if mode == "self":
        return ("self", "", "", "仅自己可见")
    if mode in ("teachers", "admins"):
        check(
            me["role"] == "admin",
            "仅管理员可发布仅老师或仅管理员可见的待办",
        )
        return (mode, "", "", "所有老师" if mode == "teachers" else "所有管理员")
    pscope = user_perms(me).get("publish_scope", "class")
    if mode == "all":
        if me["role"] == "admin" or pscope == "all":
            return ("all", "", "", "全体")
        if pscope == "grade" and me.get("grade"):
            return ("grade", me["grade"], "", me["grade"])
        if pscope == "class" and me.get("grade") and me.get("room"):
            return ("class", me["grade"], me["room"], me["grade"] + me["room"])
        check(False, "当前账号缺少管理范围，请联系管理员")
    if mode == "grade":
        check(
            me["role"] == "admin" or pscope in ("all", "grade"),
            "当前账号仅限按班级范围发布",
        )
        g = payload.scope_grade or me.get("grade", "")
        check(g, "请选择年级", 422)
        if me["role"] != "admin" and pscope == "grade":
            check(g == me.get("grade"), "仅可发布到本人所属年级")
        return ("grade", g, "", g)
    # class
    g = payload.scope_grade or me.get("grade", "")
    r = payload.scope_room or me.get("room", "")
    check(g and r, "请选择年级和班级", 422)
    if me["role"] != "admin":
        if pscope == "grade":
            check(g == me.get("grade"), "仅可发布到本人所属年级")
        elif pscope == "class":
            check(
                g == me.get("grade") and r == me.get("room"),
                "仅可发布到本人所属班级",
            )
    return ("class", g, r, g + r)


def _event_visible(ev: dict, me) -> bool:
    if ev["author"] == me["id"]:
        return True
    sm = ev.get("scope_mode") or "all"
    if sm == "self":
        return False
    if me["role"] == "admin" or bool(me.get("perms", {}).get("moderate")):
        return True
    if sm == "all":
        return True
    if sm == "teachers":
        return me["role"] == "teacher"
    if sm == "admins":
        return me["role"] == "admin"
    if sm == "grade":
        return bool(ev.get("scope_grade")) and (
            me.get("grade") == ev["scope_grade"]
            or (me["role"] == "teacher" and not me.get("grade"))
        )
    if sm == "class":
        return (
            me.get("grade") == ev.get("scope_grade")
            and me.get("room") == ev.get("scope_room")
        )
    return False


@router.get("/groups")
def calendar_groups(db: DB, me: User):
    check(_can_publish_calendar(me), "无权获取发布范围")
    where, args = eff_scope(me)
    return list(
        map(
            dict,
            db.execute(
                f"""SELECT grade,room,COUNT(*) AS total FROM users
                    WHERE {where} AND active AND role='student'
                    GROUP BY grade,room ORDER BY grade,room""",
                args,
            ),
        )
    )


@router.get("")
def list_events(
    db: DB,
    me: User,
    month: str | None = Query(default=None),
    ids: str | None = Query(default=None, max_length=1050),
):
    base_sql = """SELECT e.id,e.title,e.event_date,e.end_date,e.event_time,e.kind,e.location,
        e.note,e.scope_mode,e.scope_grade,e.scope_room,e.scope_label,
        e.author,coalesce(u.name,'') AS author_name,e.created
        FROM calendar_events e LEFT JOIN users u ON u.id=e.author"""
    order_sql = """ ORDER BY e.event_date ASC,
        CASE WHEN e.event_time='' THEN '99:99' ELSE e.event_time END ASC,
        e.id ASC"""
    if ids is not None:
        # IDs are a filter only. Apply the normal visibility predicate below.
        parts = ids.split(",")
        if len(parts) > 50 or any(not re.fullmatch(r"[1-9][0-9]{0,15}", i) for i in parts):
            return []
        marks = ",".join("?" for _ in parts)
        rows = db.execute(base_sql + f" WHERE e.id IN ({marks})" + order_sql, parts).fetchall()
    elif month and MONTH_RE.match(month):
        try:
            y, m = int(month[:4]), int(month[5:7])
            last_day = calendar.monthrange(y, m)[1]
            start = f"{y:04d}-{m:02d}-01"
            end = f"{y:04d}-{m:02d}-{last_day:02d}"
        except ValueError:
            return []
        rows = db.execute(
            base_sql
            + """ WHERE substr(e.event_date,1,7)=?
                OR (e.end_date<>'' AND e.event_date<=? AND e.end_date>=?)"""
            + order_sql,
            (month, end, start),
        ).fetchall()
    else:
        rows = db.execute(base_sql + order_sql + " LIMIT 300").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        if _event_visible(d, me):
            out.append(d)
    return out


@router.post("", status_code=201)
def create_event(payload: CalendarEventIn, db: DB, me: User):
    scope_mode, scope_grade, scope_room, scope_label = _resolve_calendar_scope(
        me, payload
    )
    ts = now()
    with write(db):
        cur = db.execute(
            """INSERT INTO calendar_events(
                title,event_date,end_date,event_time,kind,location,note,
                scope_mode,scope_grade,scope_room,scope_label,author,created
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                payload.title,
                payload.event_date,
                payload.end_date,
                payload.event_time,
                payload.kind,
                payload.location,
                payload.note,
                scope_mode,
                scope_grade,
                scope_room,
                scope_label,
                me["id"],
                ts,
            ),
        )
        eid = cur.lastrowid
        audit(db, me["id"], "create_calendar_event", eid)
    return {
        "id": eid,
        "title": payload.title,
        "event_date": payload.event_date,
        "end_date": payload.end_date,
        "event_time": payload.event_time,
        "kind": payload.kind,
        "location": payload.location,
        "note": payload.note,
        "scope_mode": scope_mode,
        "scope_grade": scope_grade,
        "scope_room": scope_room,
        "scope_label": scope_label,
        "author": me["id"],
        "author_name": me["name"],
        "created": ts,
    }


@router.delete("/{ident}")
def delete_event(ident: ID, db: DB, me: User):
    with write(db):
        row = db.execute(
            "SELECT id,author,scope_mode FROM calendar_events WHERE id=?", (ident,)
        ).fetchone()
        check(row, "活动不存在", 404)
        if (row["scope_mode"] or "all") == "self":
            check(row["author"] == me["id"], "仅可删除自己的个人待办")
        else:
            check(
                me["role"] == "admin"
                or bool(me.get("perms", {}).get("moderate"))
                or row["author"] == me["id"],
                "无权删除此活动",
            )
        db.execute("DELETE FROM calendar_events WHERE id=?", (ident,))
        audit(db, me["id"], "delete_calendar_event", ident)
    return {"ok": True}
