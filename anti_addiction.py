"""Student anti-addiction controls for weather and campus news."""

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import Field

from accounts import AntiAddictionManager, DB, Input, User
from db import audit, check, dump, now, write

router = APIRouter(prefix="/api/anti-addiction")

BEIJING = timezone(timedelta(hours=8))
DEFAULT_WINDOWS = [
    {"start": "12:00", "end": "13:30"},
    {"start": "17:30", "end": "21:00"},
]
TIME_RE = re.compile(r"^(\d{2}):(\d{2})$")


def _parse_hhmm(value: str, *, allow_24: bool = False) -> int:
    m = TIME_RE.fullmatch(value.strip())
    check(m, "时间格式需为 HH:MM", 422)
    h, minute = int(m.group(1)), int(m.group(2))
    if allow_24 and h == 24 and minute == 0:
        return 1440
    check(0 <= h <= 23 and 0 <= minute <= 59, "时间格式无效", 422)
    return h * 60 + minute


def _normalize_windows(raw) -> list[dict]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw or "[]")
        except Exception:
            raw = list(DEFAULT_WINDOWS)
    if not isinstance(raw, list):
        return list(DEFAULT_WINDOWS)
    parsed = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        start = str(item.get("start", "")).strip()
        end = str(item.get("end", "")).strip()
        try:
            s_min = _parse_hhmm(start, allow_24=False)
            e_min = _parse_hhmm(end, allow_24=True)
        except HTTPException:
            continue
        if s_min < e_min:
            parsed.append((s_min, e_min, {"start": start, "end": end}))
    parsed.sort(key=lambda x: (x[0], x[1]))
    return [x[2] for x in parsed]


def get_config(db) -> dict:
    row = db.execute(
        "SELECT enabled,daily_limit_minutes,weekday_windows,weekend_all_day,updated FROM anti_addiction_config WHERE id=1"
    ).fetchone()
    if not row:
        return {
            "enabled": True,
            "daily_limit_minutes": 30,
            "weekday_windows": list(DEFAULT_WINDOWS),
            "weekend_all_day": True,
            "updated": 0,
        }
    return {
        "enabled": bool(row["enabled"]),
        "daily_limit_minutes": int(row["daily_limit_minutes"]),
        "weekday_windows": _normalize_windows(row["weekday_windows"]),
        "weekend_all_day": bool(row["weekend_all_day"]),
        "updated": int(row["updated"]),
    }


def _bj_datetime(ts: int | None = None) -> datetime:
    return datetime.fromtimestamp(now() if ts is None else ts, BEIJING)


def _window_bounds(w: dict) -> tuple[int, int]:
    return (
        _parse_hhmm(w["start"], allow_24=False) * 60,
        _parse_hhmm(w["end"], allow_24=True) * 60,
    )


def compute_status(db, me: dict, ts: int | None = None) -> dict:
    cfg = get_config(db)
    dt = _bj_datetime(ts)
    day = dt.strftime("%Y-%m-%d")
    is_weekend = dt.weekday() >= 5
    applies = me["role"] == "student"
    enabled = cfg["enabled"]
    daily_limit_minutes = cfg["daily_limit_minutes"]
    limit_seconds = daily_limit_minutes * 60
    weekday_windows = cfg["weekday_windows"]
    weekend_all_day = cfg["weekend_all_day"]

    weather_seconds = 0
    news_seconds = 0
    if applies:
        usage = db.execute(
            "SELECT weather_sec,news_sec FROM student_usage_daily WHERE uid=? AND day=?",
            (me["id"], day),
        ).fetchone()
        if usage:
            weather_seconds = int(usage["weather_sec"])
            news_seconds = int(usage["news_sec"])

    used_seconds = weather_seconds + news_seconds
    remaining_seconds = max(0, limit_seconds - used_seconds)

    cur_sec = dt.hour * 3600 + dt.minute * 60 + dt.second
    in_window = False
    next_window = None
    for w in weekday_windows:
        s_sec, e_sec = _window_bounds(w)
        if s_sec <= cur_sec < e_sec:
            in_window = True
            break
        if s_sec > cur_sec and next_window is None:
            next_window = f"{w['start']}-{w['end']}"

    if not in_window and next_window is None:
        tomorrow_weekend = (dt.weekday() + 1) % 7 >= 5
        if tomorrow_weekend and weekend_all_day:
            next_window = "明日全天"
        elif weekday_windows:
            first = weekday_windows[0]
            next_window = f"明日 {first['start']}-{first['end']}"

    allowed = True
    reason = ""
    message = ""
    if applies and enabled:
        if used_seconds >= limit_seconds:
            allowed = False
            reason = "limit_reached"
            message = (
                f"今日天气与资讯浏览时长已达上限（{daily_limit_minutes} 分钟），"
                "请合理安排学习与休息时间，明天再来看吧"
            )
        elif not (is_weekend and weekend_all_day) and not in_window:
            allowed = False
            reason = "outside_window"
            extra = f"（下次开放：{next_window}）" if next_window else ""
            message = f"当前不在开放时段，请在开放时段浏览天气和校园资讯{extra}"

    return {
        "applies": applies,
        "enabled": enabled,
        "allowed": allowed,
        "reason": reason,
        "message": message,
        "daily_limit_minutes": daily_limit_minutes,
        "used_seconds": used_seconds,
        "weather_seconds": weather_seconds,
        "news_seconds": news_seconds,
        "remaining_seconds": remaining_seconds,
        "is_weekend": is_weekend,
        "weekend_all_day": weekend_all_day,
        "weekday_windows": weekday_windows,
        "next_window": None if allowed else next_window,
    }


def enforce_student_access(db, me: dict, ts: int | None = None):
    if not me or me.get("role") != "student":
        return
    status = compute_status(db, me, ts)
    if not status["allowed"]:
        raise HTTPException(403, status["message"] or "当前暂不可访问该板块")


class TimeWindow(Input):
    start: str = Field(min_length=5, max_length=5)
    end: str = Field(min_length=5, max_length=5)


class ConfigUpdate(Input):
    enabled: bool
    daily_limit_minutes: int = Field(ge=0, le=1440)
    weekday_windows: list[TimeWindow] = Field(default_factory=list, max_length=12)
    weekend_all_day: bool


class Heartbeat(Input):
    section: Literal["weather", "news"]
    seconds: int = Field(ge=1, le=60)


@router.get("/status")
def status(db: DB, me: User):
    return compute_status(db, me)


@router.post("/heartbeat")
def heartbeat(payload: Heartbeat, db: DB, me: User):
    ts = now()
    if me["role"] != "student":
        return compute_status(db, me, ts)
    current = compute_status(db, me, ts)
    if not current["allowed"]:
        return current
    day = _bj_datetime(ts).strftime("%Y-%m-%d")
    with write(db):
        row = db.execute(
            "SELECT last_beat FROM student_usage_daily WHERE uid=? AND day=?",
            (me["id"], day),
        ).fetchone()
        last_beat = int(row["last_beat"]) if row else 0
        # Guard against rapid duplicate bursts (< 2s) from duplicate tabs or double submits.
        if not (last_beat and 0 <= ts - last_beat < 2):
            add_w = payload.seconds if payload.section == "weather" else 0
            add_n = payload.seconds if payload.section == "news" else 0
            db.execute(
                """INSERT INTO student_usage_daily(uid,day,weather_sec,news_sec,last_beat)
                   VALUES(?,?,?,?,?)
                   ON CONFLICT(uid,day) DO UPDATE SET
                     weather_sec=weather_sec+excluded.weather_sec,
                     news_sec=news_sec+excluded.news_sec,
                     last_beat=excluded.last_beat""",
                (me["id"], day, add_w, add_n, ts),
            )
    return compute_status(db, me, ts)


@router.get("/config")
def read_config(db: DB, me: AntiAddictionManager):
    return get_config(db)


@router.put("/config")
def update_config(payload: ConfigUpdate, db: DB, me: AntiAddictionManager):
    parsed = []
    for w in payload.weekday_windows:
        start = w.start.strip()
        end = w.end.strip()
        s_min = _parse_hhmm(start, allow_24=False)
        e_min = _parse_hhmm(end, allow_24=True)
        check(s_min < e_min, "开放时段结束时间需晚于开始时间", 422)
        parsed.append((s_min, e_min, {"start": start, "end": end}))
    parsed.sort(key=lambda x: (x[0], x[1]))
    for i in range(1, len(parsed)):
        check(parsed[i - 1][1] <= parsed[i][0], "开放时段不可重叠", 422)
    cleaned_windows = [x[2] for x in parsed]
    ts = now()
    with write(db):
        db.execute("INSERT OR IGNORE INTO anti_addiction_config(id) VALUES(1)")
        db.execute(
            """UPDATE anti_addiction_config
               SET enabled=?,daily_limit_minutes=?,weekday_windows=?,weekend_all_day=?,updated=?
               WHERE id=1""",
            (
                int(payload.enabled),
                payload.daily_limit_minutes,
                dump(cleaned_windows),
                int(payload.weekend_all_day),
                ts,
            ),
        )
        audit(db, me["id"], "anti_addiction_config", dump(cleaned_windows))
    return get_config(db)


@router.get("/stats")
def stats(
    db: DB,
    me: AntiAddictionManager,
    day: str = "",
    days: int = Query(default=7, ge=1, le=90),
    q: str = "",
):
    day_str = day.strip()
    if day_str:
        try:
            end_date = datetime.strptime(day_str, "%Y-%m-%d").date()
        except ValueError:
            check(False, "日期格式需为 YYYY-MM-DD", 422)
        day_str = end_date.strftime("%Y-%m-%d")
    else:
        end_date = _bj_datetime().date()
        day_str = end_date.strftime("%Y-%m-%d")
    start_str = (end_date - timedelta(days=days - 1)).strftime("%Y-%m-%d")

    sql = """SELECT u.id AS uid,u.username,u.name,u.grade,u.room,
        COALESCE(t.weather_sec,0) AS today_weather_sec,
        COALESCE(t.news_sec,0) AS today_news_sec,
        COALESCE(r.weather_sec,0) AS range_weather_sec,
        COALESCE(r.news_sec,0) AS range_news_sec
        FROM users u
        LEFT JOIN student_usage_daily t ON t.uid=u.id AND t.day=?
        LEFT JOIN (
            SELECT uid,SUM(weather_sec) AS weather_sec,SUM(news_sec) AS news_sec
            FROM student_usage_daily
            WHERE day>=? AND day<=?
            GROUP BY uid
        ) r ON r.uid=u.id
        WHERE u.role='student'"""
    args = [day_str, start_str, day_str]
    q_clean = q.strip()
    if q_clean:
        sql += " AND (instr(lower(u.name),lower(?)) OR instr(lower(u.username),lower(?)) OR instr(lower(u.grade || u.room),lower(?)))"
        args.extend([q_clean, q_clean, q_clean])
    sql += " ORDER BY (COALESCE(t.weather_sec,0)+COALESCE(t.news_sec,0)) DESC, (COALESCE(r.weather_sec,0)+COALESCE(r.news_sec,0)) DESC, u.grade, u.room, u.id"

    items = []
    active_students = 0
    today_total_all = 0
    range_total_all = 0
    for row in db.execute(sql, args):
        tw = int(row["today_weather_sec"])
        tn = int(row["today_news_sec"])
        tt = tw + tn
        rw = int(row["range_weather_sec"])
        rn = int(row["range_news_sec"])
        rt = rw + rn
        if tt > 0:
            active_students += 1
        today_total_all += tt
        range_total_all += rt
        items.append(
            {
                "uid": row["uid"],
                "username": row["username"],
                "name": row["name"],
                "grade": row["grade"],
                "room": row["room"],
                "today_weather_sec": tw,
                "today_news_sec": tn,
                "today_total_sec": tt,
                "range_weather_sec": rw,
                "range_news_sec": rn,
                "range_total_sec": rt,
            }
        )
    return {
        "day": day_str,
        "days": days,
        "summary": {
            "active_students": active_students,
            "today_total_sec": today_total_all,
            "range_total_sec": range_total_all,
        },
        "items": items,
    }
