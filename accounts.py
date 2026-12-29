import csv
import hashlib
import io
import json
import re
import secrets
import threading
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from db import audit, check, connection, dump, matches, now, password_hash, write

router = APIRouter(prefix="/api")
ID = Annotated[int, Field(ge=1, le=2**63 - 1)]
DB = Annotated[object, Depends(connection)]
PUBLIC = "id,username,name,role,grade,room,manager,active,must_change,department,titles,perms,duty,avatar"
DUMMY = password_hash(secrets.token_urlsafe())
HASH_WORKERS = threading.BoundedSemaphore(3)

DEPARTMENTS = ("", "新疆籍学生自管会", "民族教育管理办公室")
DEPT_TITLES = {
    "": (),
    "新疆籍学生自管会": ("无", "主席", "副主席", "部长", "副部长"),
    "民族教育管理办公室": (
        "主任/副主任",
        "主任",
        "副主任",
        "民族教育管理办公室主任",
        "民族教育管理办公室副主任",
        "内派教师",
        "班主任",
    ),
}


def default_scope(role, grade, room):
    if role == "admin" or (not grade and not room):
        return "all"
    if not room:
        return "grade"
    return "class"


def default_perms(role, grade="", room="", manager=0):
    is_admin = role == "admin"
    is_teacher = role == "teacher"
    is_staff = is_admin or is_teacher
    sc = "class" if role == "student" else default_scope(role, grade, room)
    return {
        "publish": is_staff,
        "publish_news": is_staff,
        "publish_notice": is_staff,
        "publish_form": is_staff,
        "publish_calendar": is_staff,
        "publish_scope": sc,
        "notify_individual": is_staff,
        "reply_feedback": is_staff,
        "manage_accounts": bool(is_admin or (is_teacher and manager)),
        "manage_scope": sc,
        "view_summary": is_staff,
        "moderate": is_admin,
        "anti_addiction": is_admin,
    }


def normalize_perms(raw, role, grade="", room="", manager=0):
    base = default_perms(role, grade, room, manager)
    if isinstance(raw, dict):
        has_granular_publish = any(
            k in raw for k in ("publish_news", "publish_notice", "publish_form")
        )
        if "publish" in raw and not has_granular_publish:
            pub = bool(raw["publish"])
            base["publish_news"] = pub
            base["publish_notice"] = pub
            base["publish_form"] = pub
        for k in (
            "publish_news",
            "publish_notice",
            "publish_form",
            "publish_calendar",
            "notify_individual",
            "reply_feedback",
            "manage_accounts",
            "view_summary",
            "moderate",
            "anti_addiction",
        ):
            if k in raw:
                base[k] = bool(raw[k])
        if raw.get("publish_scope") in ("all", "grade", "class"):
            base["publish_scope"] = raw["publish_scope"]
        if raw.get("manage_scope") in ("all", "grade", "class"):
            base["manage_scope"] = raw["manage_scope"]
    if role == "admin":
        base.update(
            {
                "publish": True,
                "publish_news": True,
                "publish_notice": True,
                "publish_form": True,
                "publish_calendar": True,
                "publish_scope": "all",
                "notify_individual": True,
                "reply_feedback": True,
                "manage_accounts": True,
                "manage_scope": "all",
                "view_summary": True,
                "moderate": True,
                "anti_addiction": True,
            }
        )
    else:
        base["publish"] = bool(
            base["publish_news"] or base["publish_notice"] or base["publish_form"]
        )
    return base


def validate_dept_titles(department, titles):
    check(department in DEPARTMENTS, "所属部门无效", 422)
    allowed = DEPT_TITLES[department]
    cleaned = []
    for t in titles:
        t = str(t).strip()
        if not t:
            continue
        check(t in allowed, f"部门「{department or '无'}」不支持职务：{t}", 422)
        if t not in cleaned:
            cleaned.append(t)
    if department == "新疆籍学生自管会" and "无" in cleaned and len(cleaned) > 1:
        cleaned = [t for t in cleaned if t != "无"]
    return department, cleaned


def serialize_user(row):
    d = dict(row)
    try:
        titles = json.loads(d.get("titles") or "[]")
        if not isinstance(titles, list):
            titles = []
    except Exception:
        titles = []
    try:
        raw_perms = json.loads(d.get("perms") or "{}")
    except Exception:
        raw_perms = {}
    d["department"] = d.get("department") or ""
    d["titles"] = titles
    d["duties"] = "|".join(x for x in titles if x != "无")
    d["perms"] = normalize_perms(
        raw_perms, d["role"], d.get("grade", ""), d.get("room", ""), d.get("manager", 0)
    )
    d["manager"] = 1 if d["perms"]["manage_accounts"] else 0
    return d


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Login(Input):
    username: str = Field(min_length=1, max_length=48)
    password: str = Field(min_length=1, max_length=128)


class Change(Input):
    old: str = Field(max_length=128)
    new: str = Field(min_length=6, max_length=128)


class Import(Input):
    csv: str = Field(min_length=1, max_length=100000)


class Status(Input):
    active: bool


SESSION_TTL = 30 * 86400
SESSION_RENEW_INTERVAL = 86400


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def who(request: Request, db: DB):
    token = request.cookies.get("hly", "")
    tok_digest = digest(token) if token else ""
    srow = (
        db.execute(
            "SELECT uid,expires,revoked_reason FROM sessions WHERE digest=?",
            (tok_digest,),
        ).fetchone()
        if tok_digest
        else None
    )
    if srow and srow["revoked_reason"] == "kicked":
        check(False, "该账号已在其他设备登录，当前设备已下线", 401)
    ts = now()
    row = (
        db.execute(
            f"SELECT {PUBLIC} FROM users WHERE active=1 AND id=?",
            (srow["uid"],),
        ).fetchone()
        if srow and not srow["revoked_reason"] and srow["expires"] > ts
        else None
    )
    check(row, "请重新登录", 401)
    if (
        request.method in ("GET", "HEAD")
        and srow["expires"] < ts + SESSION_TTL - SESSION_RENEW_INTERVAL
    ):
        with db:
            db.execute(
                "UPDATE sessions SET expires=? WHERE digest=? AND revoked_reason=''",
                (ts + SESSION_TTL, tok_digest),
            )
        request.state._renew_session_token = token
    return serialize_user(row)


def user(me=Depends(who)):
    check(not me["must_change"], "请先修改初始密码")
    return me


def staff(me=Depends(user)):
    check(me["role"] in ("teacher", "admin"))
    return me


def publisher(me=Depends(user)):
    check(
        me["role"] == "admin"
        or me["perms"].get("publish")
        or me["perms"].get("notify_individual"),
        "无权发布内容",
    )
    return me


def moderator(me=Depends(user)):
    check(me["role"] == "admin" or me["perms"].get("moderate"), "无权进行信息管理审核")
    return me


def manager(me=Depends(user)):
    check(me["role"] == "admin" or me["manager"] or me["perms"].get("manage_accounts"))
    return me


def anti_addiction_manager(me=Depends(user)):
    check(
        me["role"] == "admin" or me["perms"].get("anti_addiction"),
        "无权管理防沉迷设置",
    )
    return me


User = Annotated[dict, Depends(user)]
Staff = Annotated[dict, Depends(staff)]
Publisher = Annotated[dict, Depends(publisher)]
Moderator = Annotated[dict, Depends(moderator)]
Manager = Annotated[dict, Depends(manager)]
AntiAddictionManager = Annotated[dict, Depends(anti_addiction_manager)]


def scope(me):
    if me["role"] == "admin":
        return "1", []
    mscope = me["perms"].get("manage_scope") or default_scope(
        me["role"], me.get("grade", ""), me.get("room", "")
    )
    if mscope == "all":
        return "role='student'", []
    if mscope == "grade":
        check(me.get("grade"), "账号管理范围缺少年级，请联系管理员")
        return "role='student' AND grade=?", [me["grade"]]
    check(
        me.get("grade") and me.get("room"),
        "账号管理范围缺少年级或班级，请联系管理员",
    )
    return "role='student' AND grade=? AND room=?", [me["grade"], me["room"]]


def in_manage_scope(me, grade, room):
    if me["role"] == "admin":
        return True
    mscope = me["perms"].get("manage_scope") or default_scope(
        me["role"], me.get("grade", ""), me.get("room", "")
    )
    if mscope == "all":
        return True
    if mscope == "grade":
        return bool(me.get("grade")) and grade == me["grade"]
    return (
        bool(me.get("grade") and me.get("room"))
        and grade == me["grade"]
        and room == me["room"]
    )


# The users table only stores a verifier for non-admins and fresh demo accounts.
VERIFIER = """CASE WHEN role='admin' AND password='' THEN
 (SELECT verifier FROM vault.admins v WHERE v.username=users.username)
 ELSE password END"""


@router.post("/login")
def login(payload: Login, request: Request, response: Response, db: DB):
    name = payload.username.strip().lower()
    ip = request.client.host if request.client else "unknown"
    keys = ("u:" + name, "ip:" + ip)
    with HASH_WORKERS:
        with write(db):
            db.execute("DELETE FROM failures WHERE at<=?", (now() - 600,))
            for key, limit in zip(keys, (8, 150)):
                count = db.execute(
                    "SELECT COUNT(*) FROM failures WHERE key=?", (key,)
                ).fetchone()[0]
                check(count < limit, "登录尝试过多，请稍后再试", 429)
            # Reserve an attempt before the expensive password verification.
            attempts = [
                db.execute("INSERT INTO failures VALUES(?,?)", (k, now())).lastrowid
                for k in keys
            ]
        row = db.execute(
            f"SELECT {PUBLIC},{VERIFIER} AS password FROM users WHERE username=?",
            (name,),
        ).fetchone()
        valid = matches(
            payload.password, row["password"] if row and row["password"] else DUMMY
        )
    check(valid and row and row["active"], "账号或密码有误，或账号已停用", 401)
    token = secrets.token_urlsafe(32)
    with write(db):
        check(
            db.execute(
                f"SELECT 1 FROM users WHERE id=? AND active AND {VERIFIER}=?",
                (row["id"], row["password"]),
            ).fetchone(),
            "请重新登录",
            401,
        )
        ts = now()
        cur_digest = digest(request.cookies.get("hly", ""))
        db.execute("DELETE FROM failures WHERE rowid IN (?,?)", attempts)
        db.execute(
            "DELETE FROM sessions WHERE (revoked_reason='' AND expires<=?) OR (revoked_reason<>'' AND expires<=?)",
            (ts, ts - 86400),
        )
        if cur_digest:
            db.execute("DELETE FROM sessions WHERE digest=?", (cur_digest,))
        kicked = db.execute(
            "UPDATE sessions SET revoked_reason='kicked', expires=? WHERE uid=? AND revoked_reason='' AND expires>?",
            (ts, row["id"], ts),
        ).rowcount
        db.execute(
            "INSERT INTO sessions(digest,uid,expires,revoked_reason) VALUES(?,?,?,?)",
            (digest(token), row["id"], ts + SESSION_TTL, ""),
        )
        audit(db, row["id"], "login", row["id"])
    live_hub = getattr(request.app.state, "live", None)
    if kicked and live_hub:
        live_hub.refresh({row["id"]})
    response.set_cookie(
        "hly",
        token,
        max_age=SESSION_TTL,
        httponly=True,
        samesite="strict",
        secure=request.app.state.secure,
    )
    return serialize_user({key: row[key] for key in PUBLIC.split(",")})


@router.get("/me")
def profile(me=Depends(who)):
    return me


@router.post("/logout")
def logout(request: Request, response: Response, db: DB):
    db.execute(
        "DELETE FROM sessions WHERE digest=?", (digest(request.cookies.get("hly", "")),)
    )
    response.delete_cookie(
        "hly",
        httponly=True,
        samesite="strict",
        secure=request.app.state.secure,
    )
    return {"ok": True}


@router.post("/password")
def change(
    payload: Change, request: Request, response: Response, db: DB, me=Depends(who)
):
    check(
        len(payload.new.strip()) >= 6 and payload.old != payload.new,
        "新密码至少需要 6 位，且不能与原密码相同",
        422,
    )
    row = db.execute(
        f"SELECT password,{VERIFIER} AS verifier FROM users WHERE id=? AND active",
        (me["id"],),
    ).fetchone()
    check(row and row["verifier"], "请重新登录", 401)
    old = row["verifier"]
    with HASH_WORKERS:
        check(matches(payload.old, old), "原密码有误", 400)
        hashed = password_hash(payload.new)
    with write(db):
        if me["role"] == "admin" and not row["password"]:
            changed = db.execute(
                """UPDATE vault.admins SET verifier=?
                WHERE username=? AND verifier=? AND EXISTS
                (SELECT 1 FROM users WHERE id=? AND active AND role='admin')""",
                (hashed, me["username"], old, me["id"]),
            )
        else:
            changed = db.execute(
                "UPDATE users SET password=?,must_change=0 WHERE id=? AND password=? AND active",
                (hashed, me["id"], old),
            )
        check(changed.rowcount, "密码已更新，请重新登录", 401)
        db.execute("DELETE FROM sessions WHERE uid=?", (me["id"],))
        audit(db, me["id"], "password", me["id"])
    response.delete_cookie(
        "hly",
        httponly=True,
        samesite="strict",
        secure=request.app.state.secure,
    )
    return {"ok": True}


@router.get("/accounts")
def accounts(
    db: DB, me: Manager, q: str = "", offset: int = Query(default=0, ge=0, le=10**8)
):
    where, args = scope(me)
    where += " AND (instr(lower(name),lower(?)) OR instr(lower(username),lower(?)))"
    args.extend([q, q])
    total = db.execute("SELECT count(*) FROM users WHERE " + where, args).fetchone()[0]
    rows = db.execute(
        f"SELECT {PUBLIC},recovery_at FROM users WHERE {where} ORDER BY recovery_at DESC, id DESC LIMIT 50 OFFSET ?",
        [*args, max(0, offset)],
    )
    return {"items": [serialize_user(r) for r in rows], "total": total}


class PermsInput(Input):
    publish: bool | None = None
    publish_news: bool | None = None
    publish_notice: bool | None = None
    publish_form: bool | None = None
    publish_calendar: bool = False
    publish_scope: Literal["all", "grade", "class"] = "class"
    notify_individual: bool = False
    reply_feedback: bool = False
    manage_accounts: bool = False
    manage_scope: Literal["all", "grade", "class"] = "class"
    view_summary: bool = False
    moderate: bool = False
    anti_addiction: bool = False

    def to_dict(self):
        data = self.model_dump(exclude_none=True)
        has_granular = any(
            k in data for k in ("publish_news", "publish_notice", "publish_form")
        )
        if has_granular:
            for k in ("publish_news", "publish_notice", "publish_form"):
                data.setdefault(k, False)
        elif "publish" in data:
            pub = bool(data["publish"])
            data["publish_news"] = pub
            data["publish_notice"] = pub
            data["publish_form"] = pub
        else:
            data["publish_news"] = False
            data["publish_notice"] = False
            data["publish_form"] = False
        data["publish"] = bool(
            data["publish_news"] or data["publish_notice"] or data["publish_form"]
        )
        return data


def validate_publish_scope(role, grade, room, perms):
    if role == "admin":
        return
    if perms["publish"] or perms["reply_feedback"] or perms["notify_individual"]:
        pscope = perms["publish_scope"]
        if pscope in ("grade", "class"):
            check(grade, "发布范围限制到年级或班级时，请填写年级", 422)
        if pscope == "class":
            check(room, "发布范围为仅班级时，请填写班级", 422)
    if perms["manage_accounts"]:
        mscope = perms["manage_scope"]
        if mscope in ("grade", "class"):
            check(grade, "账号管理范围限制到年级或班级时，请填写年级", 422)
        if mscope == "class":
            check(room, "账号管理范围为仅班级时，请填写班级", 422)


def deliver_all_school_notices(db, student_uids):
    uids = list(dict.fromkeys(student_uids))
    if not uids:
        return 0
    post_ids = [
        r[0]
        for r in db.execute(
            """SELECT id FROM posts
            WHERE deleted=0 AND review_status='approved' AND kind='notice'
              AND ((audience_mode='all' AND audience IN ('全体学生', '全校学生', ''))
                   OR audience IN ('全体学生', '全校学生'))"""
        )
    ]
    delivered = 0
    for pid in post_ids:
        cur = db.executemany(
            "INSERT OR IGNORE INTO recipients(post,uid) VALUES(?,?)",
            [(pid, uid) for uid in uids],
        )
        if cur.rowcount:
            delivered += cur.rowcount
            db.execute(
                "UPDATE posts SET total=(SELECT COUNT(*) FROM recipients WHERE post=?) WHERE id=?",
                (pid, pid),
            )
    return delivered


class AccountCreate(Input):
    username: str = Field(min_length=3, max_length=40)
    name: str = Field(min_length=1, max_length=40)
    password: str = Field(default="", max_length=128)
    role: Literal["student", "teacher"]
    grade: str = Field(default="", max_length=40)
    room: str = Field(default="", max_length=40)
    department: str = Field(default="", max_length=40)
    titles: list[str] = Field(default_factory=list, max_length=10)
    perms: PermsInput | None = None

    @model_validator(mode="after")
    def clean_fields(self):
        self.username = self.username.strip()
        self.name = self.name.strip()
        self.grade = self.grade.strip()
        self.room = self.room.strip()
        self.department = self.department.strip()
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{2,39}", self.username):
            raise ValueError("账号需为 3–40 位英文、数字或 ._-")
        if not self.name or not self.name.isprintable():
            raise ValueError("姓名无效")
        if self.room and not self.grade:
            raise ValueError("填写班级时需同时填写年级")
        if self.role == "student" and (not self.grade or not self.room):
            raise ValueError("学生账号需要填写年级和班级")
        if self.password and len(self.password.strip()) < 6:
            raise ValueError("自定义密码至少需要 6 位")
        return self


class AccountUpdate(Input):
    name: str = Field(min_length=1, max_length=40)
    password: str = Field(default="", max_length=128)
    role: Literal["student", "teacher"] | None = None
    grade: str = Field(default="", max_length=40)
    room: str = Field(default="", max_length=40)
    department: str = Field(default="", max_length=40)
    titles: list[str] = Field(default_factory=list, max_length=10)
    perms: PermsInput | None = None
    active: bool | None = None

    @field_validator("name", "grade", "room", "department")
    @classmethod
    def strip_text(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def clean_fields(self):
        if not self.name or not self.name.isprintable():
            raise ValueError("姓名无效")
        if self.password and len(self.password.strip()) < 6:
            raise ValueError("新密码至少需要 6 位")
        return self


@router.post("/accounts", status_code=201)
def create_account(payload: AccountCreate, db: DB, me: Manager):
    if me["role"] != "admin":
        check(
            payload.role == "student"
            and in_manage_scope(me, payload.grade, payload.room),
            "仅可创建管理范围内的学生账号",
        )
    dept, titles = validate_dept_titles(payload.department, payload.titles)
    raw_perms = (
        payload.perms.to_dict()
        if payload.perms
        else default_perms(payload.role, payload.grade, payload.room, 0)
    )
    if me["role"] != "admin":
        # 非管理员不可授予敏感管理权限
        raw_perms["manage_accounts"] = False
        raw_perms["moderate"] = False
        raw_perms["anti_addiction"] = False
    perms = normalize_perms(
        raw_perms,
        payload.role,
        payload.grade,
        payload.room,
        int(raw_perms.get("manage_accounts", False)),
    )
    raw_pwd = payload.password.strip()
    validate_publish_scope(payload.role, payload.grade, payload.room, perms)
    temp_pwd = raw_pwd if raw_pwd else ("H" + secrets.token_urlsafe(12))
    must_change = 1
    with HASH_WORKERS:
        hashed = password_hash(temp_pwd)
    with write(db):
        check(
            not db.execute(
                "SELECT 1 FROM users WHERE username=?", (payload.username,)
            ).fetchone(),
            f"账号已存在 {payload.username}",
            409,
        )
        uid = db.execute(
            """INSERT INTO users(username,name,role,grade,room,manager,department,titles,perms,password,must_change)
               VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
            (
                payload.username,
                payload.name,
                payload.role,
                payload.grade,
                payload.room,
                int(perms["manage_accounts"]),
                dept,
                dump(titles),
                dump(perms),
                hashed,
                must_change,
            ),
        ).lastrowid
        if payload.role == "student":
            deliver_all_school_notices(db, [uid])
        audit(db, me["id"], "create_account", uid)
    row = db.execute(f"SELECT {PUBLIC} FROM users WHERE id=?", (uid,)).fetchone()
    return {
        "user": serialize_user(row),
        "credentials": []
        if raw_pwd
        else [{"username": payload.username, "password": temp_pwd}],
    }


@router.patch("/accounts/{uid}")
def update_account(uid: ID, payload: AccountUpdate, db: DB, me: Manager):
    target(db, me, uid)
    existing = db.execute(f"SELECT {PUBLIC} FROM users WHERE id=?", (uid,)).fetchone()
    check(existing, "账号不存在", 404)
    # Partial updates must keep assignments from CSV and batch management.
    for key in ("grade", "room", "department"):
        if key not in payload.model_fields_set:
            setattr(payload, key, existing[key])
    if (
        "titles" not in payload.model_fields_set
        and payload.department == existing["department"]
    ):
        payload.titles = json.loads(existing["titles"] or "[]")
    check(not payload.room or payload.grade, "填写班级时需同时填写年级", 422)
    role_val = payload.role or existing["role"]
    check(
        role_val == existing["role"],
        "请为新角色单独建立账号，避免沿用旧身份的历史数据",
        422,
    )
    if me["role"] != "admin":
        check(
            role_val == "student" and in_manage_scope(me, payload.grade, payload.room),
            "仅可修改管理范围内的学生账号",
        )
    if role_val == "student":
        check(payload.grade and payload.room, "学生账号需要填写年级和班级", 422)
    dept, titles = validate_dept_titles(payload.department, payload.titles)
    raw_perms = (
        payload.perms.to_dict()
        if payload.perms
        else json.loads(existing["perms"] or "{}")
    )
    if me["role"] != "admin":
        raw_perms["manage_accounts"] = False
        raw_perms["moderate"] = False
        raw_perms["anti_addiction"] = False
    perms = normalize_perms(
        raw_perms, role_val, payload.grade, payload.room, existing["manager"]
    )
    validate_publish_scope(role_val, payload.grade, payload.room, perms)
    raw_pwd = payload.password.strip()
    hashed = None
    if raw_pwd:
        with HASH_WORKERS:
            hashed = password_hash(raw_pwd)
    active_val = (
        int(payload.active)
        if "active" in payload.model_fields_set and payload.active is not None
        else existing["active"]
    )
    with write(db):
        target(db, me, uid)
        if existing["titles"] != dump(titles):
            current = db.execute(
                "SELECT duty FROM users WHERE id=?", (uid,)
            ).fetchone()[0]
            if current not in titles:
                db.execute("UPDATE users SET duty='' WHERE id=?", (uid,))
        db.execute(
            """UPDATE users SET name=?,role=?,grade=?,room=?,manager=?,department=?,titles=?,perms=?,active=? WHERE id=?""",
            (
                payload.name,
                role_val,
                payload.grade,
                payload.room,
                int(perms["manage_accounts"]),
                dept,
                dump(titles),
                dump(perms),
                active_val,
                uid,
            ),
        )
        if hashed:
            db.execute(
                "UPDATE users SET password=?,must_change=1 WHERE id=?", (hashed, uid)
            )
        db.execute("DELETE FROM sessions WHERE uid=?", (uid,))
        audit(db, me["id"], "update_account", uid)
    row = db.execute(f"SELECT {PUBLIC} FROM users WHERE id=?", (uid,)).fetchone()
    return serialize_user(row)


HEADER = ["账号", "姓名", "角色", "年级", "班级", "可管理学生账号"]


STUDENT_DUTIES = {"主席", "副主席", "部长", "副部长"}
OFFICE = "民族教育管理办公室"
TEACHER_DUTIES = {
    OFFICE + "主任",
    OFFICE + "副主任",
    "主任/副主任",
    "内派教师",
    "班主任",
}
AVATAR_FILE = r"[一-龥a-zA-Z0-9_-]{1,60}\.(?:jpg|jpeg|png|webp)"


def csv_titles(role, options):
    if not options:
        return "", "[]"
    return ("新疆籍学生自管会" if role == "student" else OFFICE), dump(
        options.split("|")
    )


def parse_csv(text, me, root=None, update=False):
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")), strict=True)
    columns = next(reader, None)
    check(
        columns in [HEADER, HEADER + ["职务"], HEADER + ["职务", "头像"]],
        "请核对 CSV 模板表头",
        422,
    )
    check(not update or len(columns) == 8, "更新资料需使用含职务、头像的八列模板", 422)
    rows, seen = [], set()
    for index, line in enumerate(reader, 2):
        if not line:
            continue

        def validate(ok, msg):
            check(ok, f"第 {index} 行，{msg}", 422)

        validate(len(line) == len(columns), "列数与表头不符")
        username, name, role, grade, room, grant, duties, avatar = [
            s.strip() for s in line
        ] + [""] * (8 - len(line))
        if role == "新疆籍学生":
            role = "学生"
        values = list(
            dict.fromkeys(s.strip() for s in re.split(r"[|、；;]", duties) if s.strip())
        )
        if role == "教师":
            values = [OFFICE + s if s in ("主任", "副主任") else s for s in values]
        validate(
            set(values) <= (STUDENT_DUTIES if role == "学生" else TEACHER_DUTIES),
            "职务与角色不匹配",
        )
        if avatar and not re.fullmatch(r"[一-龥a-zA-Z0-9]{1,2}", avatar):
            validate(
                re.fullmatch(AVATAR_FILE, avatar, re.I)
                and root
                and (root / "avatars" / avatar).is_file()
                and not (root / "avatars" / avatar).is_symlink(),
                "头像需为一至两个字，或已放入服务器头像目录的图片文件名",
            )
        validate(
            re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{2,39}", username),
            "账号需为 3–40 位英文、数字或 ._-",
        )
        validate(username.lower() not in seen, "账号重复")
        seen.add(username.lower())
        validate(
            name and all(len(s) <= 40 and s.isprintable() for s in (name, grade, room)),
            "姓名、年级或班级无效",
        )
        validate(
            role in ("学生", "教师") and grant in ("是", "否", ""), "角色或管理权限无效"
        )
        validate(not room or grade, "填写班级时需同时填写年级")
        if role == "学生":
            validate(grade and room and grant != "是", "学生需要年级和班级且不能授权")
        if me["role"] != "admin":
            check(
                role == "学生" and in_manage_scope(me, grade, room),
                "仅可导入管理范围内的学生",
            )
        rows.append(
            (
                username,
                name,
                {"学生": "student", "教师": "teacher"}[role],
                grade,
                room,
                int(grant == "是"),
                "|".join(values),
                values[0] if values and role == "教师" else "",
                avatar,
            )
        )
        validate(len(rows) <= 100, "每批最多导入 100 人")
    check(rows, "没有账号数据", 422)
    return rows


@router.post("/accounts/import")
def import_accounts(payload: Import, request: Request, db: DB, me: Manager):
    try:
        rows = parse_csv(payload.csv, me, request.app.state.root)
    except csv.Error:
        check(False, "CSV 格式错误", 422)
    check_names = (
        "SELECT username FROM users WHERE username IN ("
        + ",".join("?" for _ in rows)
        + ")"
    )
    names = [r[0] for r in rows]

    def available():
        conflict = db.execute(check_names, names).fetchone()
        if conflict:
            check(False, "账号已存在 " + conflict[0], 409)

    available()
    credentials = [
        {"username": r[0], "password": "H" + secrets.token_urlsafe(12)} for r in rows
    ]
    with HASH_WORKERS:
        hashes = [password_hash(item["password"]) for item in credentials]
    with write(db):
        available()
        student_uids = []
        for r, h in zip(rows, hashes):
            uid = db.execute(
                """INSERT INTO users(username,name,role,grade,room,manager,department,titles,duty,avatar,password,must_change)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,1)""",
                (*r[:6], *csv_titles(r[2], r[6]), *r[7:], h),
            ).lastrowid
            if r[2] == "student":
                student_uids.append(uid)
        if student_uids:
            deliver_all_school_notices(db, student_uids)
        audit(db, me["id"], "import", len(rows))
    return credentials


def target(db, me, uid):
    where, args = scope(me)
    check(
        uid != me["id"]
        and db.execute(
            f"SELECT 1 FROM users WHERE id=? AND role!='admin' AND {where}",
            [uid, *args],
        ).fetchone(),
        "不可操作此账号",
    )


@router.post("/accounts/{uid}/status")
def status(uid: ID, payload: Status, db: DB, me: Manager):
    with write(db):
        target(db, me, uid)
        db.execute("UPDATE users SET active=? WHERE id=?", (payload.active, uid))
        db.execute("DELETE FROM sessions WHERE uid=?", (uid,))
        audit(db, me["id"], "enable" if payload.active else "disable", uid)
    return {"ok": True}


@router.post("/accounts/{uid}/reset")
def reset(uid: ID, db: DB, me: Manager):
    password = "H" + secrets.token_urlsafe(12)
    target(db, me, uid)
    with HASH_WORKERS:
        hashed = password_hash(password)
    with write(db):
        target(db, me, uid)
        db.execute(
            "UPDATE users SET password=?,must_change=1 WHERE id=?", (hashed, uid)
        )
        db.execute("DELETE FROM sessions WHERE uid=?", (uid,))
        audit(db, me["id"], "reset", uid)
    return {"password": password}


def _delete_user_records(db, uid, actor_id):
    row = db.execute(
        "SELECT id, username, role FROM users WHERE id=?", (uid,)
    ).fetchone()
    check(row, "账号不存在", 404)
    check(row["id"] != actor_id and row["role"] != "admin", "不可删除管理员账号或当前登录账号")
    media_ids = []
    db.execute("DELETE FROM sessions WHERE uid=?", (uid,))
    db.execute("DELETE FROM push_subscriptions WHERE uid=?", (uid,))
    db.execute("DELETE FROM student_usage_daily WHERE uid=?", (uid,))
    affected_pids = [
        r[0]
        for r in db.execute("SELECT DISTINCT post FROM recipients WHERE uid=?", (uid,))
    ]
    db.execute("DELETE FROM recipients WHERE uid=?", (uid,))
    for pid in affected_pids:
        db.execute(
            """UPDATE posts SET
               total=(SELECT COUNT(*) FROM recipients WHERE post=?),
               reads=(SELECT COUNT(*) FROM recipients WHERE post=? AND read_at IS NOT NULL),
               submitted=(SELECT COUNT(*) FROM recipients WHERE post=? AND sent_at IS NOT NULL)
               WHERE id=? AND deleted=0""",
            (pid, pid, pid, pid),
        )
    sched_ids = [
        r[0] for r in db.execute("SELECT id FROM scheduled_posts WHERE author=?", (uid,))
    ]
    for sid in sched_ids:
        files = db.execute(
            "DELETE FROM scheduled_media WHERE schedule=? RETURNING media", (sid,)
        ).fetchall()
        for (mid,) in files:
            mrow = db.execute(
                "DELETE FROM media WHERE id=? AND post IS NULL RETURNING id,backend,poster",
                (mid,),
            ).fetchone()
            if mrow:
                db.execute(
                    "INSERT OR IGNORE INTO media_cleanup VALUES(?,?,?)", tuple(mrow)
                )
                media_ids.append(mrow[0])
    db.execute("DELETE FROM scheduled_posts WHERE author=?", (uid,))
    db.execute("DELETE FROM feedback WHERE student=? OR teacher=?", (uid, uid))
    post_ids = [
        r[0] for r in db.execute("SELECT id FROM posts WHERE author=?", (uid,))
    ]
    for pid in post_ids:
        for mrow in db.execute(
            "DELETE FROM media WHERE post=? RETURNING id,backend,poster", (pid,)
        ).fetchall():
            db.execute("INSERT OR IGNORE INTO media_cleanup VALUES(?,?,?)", tuple(mrow))
            media_ids.append(mrow[0])
        db.execute("UPDATE feedback SET reply_post=NULL WHERE reply_post=?", (pid,))
        db.execute("DELETE FROM scheduled_posts WHERE post=?", (pid,))
        db.execute("DELETE FROM recipients WHERE post=?", (pid,))
    db.execute("DELETE FROM posts WHERE author=?", (uid,))
    for mrow in db.execute(
        "DELETE FROM media WHERE owner=? RETURNING id,backend,poster", (uid,)
    ).fetchall():
        db.execute("INSERT OR IGNORE INTO media_cleanup VALUES(?,?,?)", tuple(mrow))
        media_ids.append(mrow[0])
    db.execute("UPDATE audit SET actor=NULL WHERE actor=?", (uid,))
    db.execute("DELETE FROM users WHERE id=?", (uid,))
    audit(db, actor_id, "delete_account", f"{uid}:{row['username']}")
    return list(dict.fromkeys(media_ids))


@router.delete("/accounts/{uid}")
def delete_account(uid: ID, request: Request, db: DB, me: Manager):
    check(me["role"] == "admin", "仅系统管理员可删除账号")
    from media import cleanup

    with write(db):
        media_ids = _delete_user_records(db, uid, me["id"])
    for mid in media_ids:
        cleanup(db, request.app.state.storage, mid)
    live_hub = getattr(request.app.state, "live", None)
    if live_hub:
        live_hub.refresh({uid})
    return {"ok": True, "id": uid}


class BatchDelete(Input):
    ids: list[ID] = Field(min_length=1, max_length=100)


@router.post("/accounts/batch-delete")
def batch_delete_accounts(payload: BatchDelete, request: Request, db: DB, me: Manager):
    check(me["role"] == "admin", "仅系统管理员可删除账号")
    from media import cleanup

    ids = list(dict.fromkeys(payload.ids))
    all_media = []
    with write(db):
        for uid in ids:
            all_media.extend(_delete_user_records(db, uid, me["id"]))
    for mid in dict.fromkeys(all_media):
        cleanup(db, request.app.state.storage, mid)
    live_hub = getattr(request.app.state, "live", None)
    if live_hub:
        live_hub.refresh(set(ids))
    return {"ok": True, "deleted": len(ids)}


class Batch(Input):
    ids: list[ID] = Field(min_length=1, max_length=100)
    action: str = Field(pattern="^(enable|disable|reset|duties)$")
    duties: list[str] | None = Field(default=None, max_length=5)


@router.post("/accounts/batch")
def batch(payload: Batch, db: DB, me: Manager):
    ids = list(dict.fromkeys(payload.ids))

    def verify():
        for uid in ids:
            target(db, me, uid)

    if payload.action == "duties":
        check(
            payload.duties is not None and set(payload.duties) <= STUDENT_DUTIES,
            "学生职务无效",
            422,
        )
        options = list(dict.fromkeys(payload.duties))
        dept, titles = csv_titles("student", "|".join(options))
        with write(db):
            verify()
            for uid in ids:
                student = db.execute(
                    "SELECT duty FROM users WHERE id=? AND role='student'", (uid,)
                ).fetchone()
                check(student, "只能批量设置学生职务", 422)
                duty = (
                    student["duty"]
                    if student["duty"] in options
                    else (options[0] if len(options) == 1 else "")
                )
                db.execute(
                    "UPDATE users SET department=?,titles=?,duty=? WHERE id=?",
                    (dept, titles, duty, uid),
                )
                audit(db, me["id"], "batch_duties", uid)
        return {"total": len(ids), "credentials": []}
    check(payload.duties is None, "此操作不支持职务参数", 422)
    verify()
    credentials = []
    if payload.action == "reset":
        with HASH_WORKERS:
            for uid in ids:
                pwd = "H" + secrets.token_urlsafe(12)
                row = db.execute(
                    "SELECT username FROM users WHERE id=?", (uid,)
                ).fetchone()
                check(row, "不可操作此账号")
                credentials.append({"username": row[0], "password": pwd})
            hashes = [password_hash(item["password"]) for item in credentials]
    with write(db):
        verify()
        if payload.action == "reset":
            db.executemany(
                "UPDATE users SET password=?,must_change=1 WHERE id=?", zip(hashes, ids)
            )
        else:
            db.executemany(
                "UPDATE users SET active=? WHERE id=?",
                [(payload.action == "enable", uid) for uid in ids],
            )
        db.executemany("DELETE FROM sessions WHERE uid=?", [(uid,) for uid in ids])
        for uid in ids:
            audit(db, me["id"], "batch_" + payload.action, uid)
    return {"total": len(ids), "credentials": credentials}


class BatchEdit(Input):
    ids: list[ID] = Field(min_length=1, max_length=100)
    apply_active: bool = False
    active: bool = True
    password_mode: Literal["keep", "set", "reset"] = "keep"
    password: str = Field(default="", max_length=128)
    apply_role: bool = False
    role: Literal["student", "teacher"] | None = None
    apply_grade: bool = False
    grade: str = Field(default="", max_length=40)
    apply_room: bool = False
    room: str = Field(default="", max_length=40)
    apply_department: bool = False
    department: str = Field(default="", max_length=40)
    titles: list[str] = Field(default_factory=list, max_length=10)
    apply_perms: bool = False
    perms: PermsInput | None = None


@router.post("/accounts/batch-edit")
def batch_edit(payload: BatchEdit, db: DB, me: Manager):
    ids = list(dict.fromkeys(payload.ids))
    if payload.apply_role:
        check(me["role"] == "admin", "仅管理员可批量修改角色")
        check(payload.role in ("student", "teacher"), "请选择目标角色", 422)
    raw_pwd = payload.password.strip()
    if payload.password_mode == "set":
        check(len(raw_pwd) >= 6, "自定义密码至少需要 6 位", 422)
    dept_val, titles_val = ("", [])
    if payload.apply_department:
        dept_val, titles_val = validate_dept_titles(
            payload.department.strip(), payload.titles
        )
    if payload.apply_perms:
        check(payload.perms is not None, "请提供权限配置", 422)
    grade_input = payload.grade.strip()
    room_input = payload.room.strip()

    def build_plan():
        planned = []
        for uid in ids:
            target(db, me, uid)
            existing = db.execute(
                f"SELECT {PUBLIC} FROM users WHERE id=?", (uid,)
            ).fetchone()
            check(existing, "账号不存在", 404)
            new_active = int(payload.active) if payload.apply_active else existing["active"]
            new_role = payload.role if payload.apply_role else existing["role"]
            new_grade = grade_input if payload.apply_grade else existing["grade"]
            new_room = room_input if payload.apply_room else existing["room"]
            check(not new_room or new_grade, "填写班级时需同时填写年级", 422)
            if new_role == "student":
                check(new_grade and new_room, "学生账号需要填写年级和班级", 422)
            if me["role"] != "admin":
                check(
                    new_role == "student" and in_manage_scope(me, new_grade, new_room),
                    "仅可修改管理范围内的学生账号",
                )
            if payload.apply_department:
                new_dept, new_titles = dept_val, titles_val
            else:
                new_dept = existing["department"]
                new_titles = json.loads(existing["titles"] or "[]")
            new_duty = existing["duty"] if existing["duty"] in new_titles else ""
            if payload.apply_perms:
                raw_perms = payload.perms.to_dict()
                if me["role"] != "admin":
                    raw_perms["manage_accounts"] = False
                    raw_perms["moderate"] = False
                    raw_perms["anti_addiction"] = False
                new_perms = normalize_perms(
                    raw_perms,
                    new_role,
                    new_grade,
                    new_room,
                    int(raw_perms.get("manage_accounts", False)),
                )
            elif payload.apply_role and new_role != existing["role"]:
                new_perms = default_perms(new_role, new_grade, new_room, 0)
            else:
                raw_perms = json.loads(existing["perms"] or "{}")
                new_perms = normalize_perms(
                    raw_perms, new_role, new_grade, new_room, existing["manager"]
                )
            validate_publish_scope(new_role, new_grade, new_room, new_perms)
            planned.append(
                {
                    "uid": uid,
                    "username": existing["username"],
                    "active": new_active,
                    "role": new_role,
                    "grade": new_grade,
                    "room": new_room,
                    "department": new_dept,
                    "titles": new_titles,
                    "duty": new_duty,
                    "perms": new_perms,
                }
            )
        return planned

    planned = build_plan()
    credentials = []
    hashes = None
    if payload.password_mode == "set":
        with HASH_WORKERS:
            hashes = [password_hash(raw_pwd) for _ in planned]
    elif payload.password_mode == "reset":
        for item in planned:
            pwd = "H" + secrets.token_urlsafe(12)
            credentials.append({"username": item["username"], "password": pwd})
        with HASH_WORKERS:
            hashes = [password_hash(item["password"]) for item in credentials]

    with write(db):
        planned = build_plan()
        for idx, item in enumerate(planned):
            db.execute(
                """UPDATE users
                   SET active=?,role=?,grade=?,room=?,manager=?,department=?,titles=?,duty=?,perms=?
                   WHERE id=?""",
                (
                    item["active"],
                    item["role"],
                    item["grade"],
                    item["room"],
                    int(item["perms"]["manage_accounts"]),
                    item["department"],
                    dump(item["titles"]),
                    item["duty"],
                    dump(item["perms"]),
                    item["uid"],
                ),
            )
            if hashes is not None:
                db.execute(
                    "UPDATE users SET password=?,must_change=1 WHERE id=?",
                    (hashes[idx], item["uid"]),
                )
        db.executemany("DELETE FROM sessions WHERE uid=?", [(uid,) for uid in ids])
        for uid in ids:
            audit(db, me["id"], "batch_edit", uid)
    return {"total": len(ids), "credentials": credentials}


class Selection(Input):
    duty: str = Field(max_length=20)


@router.post("/me/duty")
def choose_duty(payload: Selection, db: DB, me: User):
    check(me["role"] == "student")
    with write(db):
        options = db.execute(
            "SELECT titles FROM users WHERE id=?", (me["id"],)
        ).fetchone()[0]
        check(
            payload.duty in STUDENT_DUTIES and payload.duty in json.loads(options),
            "该职务未由老师分配",
        )
        db.execute("UPDATE users SET duty=? WHERE id=?", (payload.duty, me["id"]))
        audit(db, me["id"], "select_duty", payload.duty)
    return {"duty": payload.duty}


@router.get("/me/avatar")
def avatar(request: Request, me: User):
    name = me["avatar"]
    check(re.fullmatch(AVATAR_FILE, name, re.I), "没有照片", 404)
    path = request.app.state.root / "avatars" / name
    check(path.is_file() and not path.is_symlink(), "头像不存在", 404)
    return FileResponse(path)


@router.post("/accounts/profiles")
def update_profiles(payload: Import, request: Request, db: DB, me: Manager):
    try:
        rows = parse_csv(payload.csv, me, request.app.state.root, update=True)
    except csv.Error:
        check(False, "CSV 格式错误", 422)
    with write(db):
        for username, name, role, grade, room, grant, options, duty, photo in rows:
            row = db.execute(
                "SELECT * FROM users WHERE username=?", (username,)
            ).fetchone()
            check(row, "更新名单存在未知账号", 422)
            target(db, me, row["id"])
            check(
                (row["role"], row["grade"], row["room"], row["manager"])
                == (role, grade, room, grant),
                "更新资料不可更改角色、年级、班级或管理权限",
                422,
            )
            if row["duty"] in options.split("|"):
                duty = row["duty"]
            db.execute(
                "UPDATE users SET name=?, department=?, titles=?, duty=?, avatar=? WHERE id=?",
                (name, *csv_titles(role, options), duty, photo, row["id"]),
            )
            audit(db, me["id"], "profile", row["id"])
    return {"total": len(rows)}


class Recovery(Input):
    username: str = Field(min_length=1, max_length=48)


@router.post("/recovery")
def recover(payload: Recovery, request: Request, db: DB):
    # Same result for unknown, disabled and real users. Only a manager can issue a password.
    key = "recovery:" + (request.client.host if request.client else "local")
    with write(db):
        ts = now()
        db.execute("DELETE FROM failures WHERE at<=?", (ts - 600,))
        attempts = db.execute(
            "SELECT COUNT(*) FROM failures WHERE key=?", (key,)
        ).fetchone()[0]
        check(attempts < 30, "申请次数过多，请稍后再试", 429)
        db.execute("INSERT INTO failures VALUES(?,?)", (key, ts))
        db.execute(
            """UPDATE users SET recovery_at=? WHERE username=? AND active AND role!='admin'
                      AND recovery_at IS NULL""",
            (ts, payload.username.strip()),
        )
    return {"ok": True}
