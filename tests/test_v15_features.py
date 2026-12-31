import mimetypes
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

import accounts
import anti_addiction
import weather
from accounts import normalize_perms
from db import connect, init, now
from main import APP_VERSION, create_app

PASSWORD = "DemoOnly2026"
BEIJING = timezone(timedelta(hours=8))
WEATHER_PAYLOAD = {
    "current": {
        "temperature_2m": 15.0,
        "relative_humidity_2m": 55,
        "weather_code": 1,
        "wind_speed_10m": 8.0,
    },
    "daily": {
        "time": ["2026-12-28"],
        "weather_code": [1],
        "temperature_2m_max": [18.0],
        "temperature_2m_min": [9.0],
        "precipitation_probability_max": [0],
    },
}


def bj_ts(year, month, day, hour, minute=0, second=0):
    return int(datetime(year, month, day, hour, minute, second, tzinfo=BEIJING).timestamp())


class V15Features(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.app = create_app(self.temp.name, demo=True, secure=False)
        self.db = connect(self.temp.name)
        self.addCleanup(self.db.close)
        weather.reset_cache()

    def login(self, username, password=PASSWORD):
        client = TestClient(self.app, headers={"x-hly": "1"})
        self.addCleanup(client.close)
        res = client.post(
            "/api/login", json={"username": username, "password": password}
        )
        self.assertEqual(res.status_code, 200, res.text)
        return client

    def test_app_metadata_and_webp_mimetype(self):
        self.assertEqual(self.app.title, "石榴云")
        self.assertEqual(self.app.version, APP_VERSION)
        self.assertEqual(mimetypes.guess_type("banner.webp")[0], "image/webp")

    def test_department_rename_migration_and_removed_monitor(self):
        # Legacy department name migrates automatically on init().
        self.db.execute(
            "UPDATE users SET department='新疆籍学生联合会' WHERE username='student'"
        )
        init(self.temp.name)
        dept = self.db.execute(
            "SELECT department FROM users WHERE username='student'"
        ).fetchone()[0]
        self.assertEqual(dept, "新疆籍学生自管会")

        admin = self.login("admin")
        # Old department name rejected
        res = admin.post(
            "/api/accounts",
            json={
                "username": "stu_olddept",
                "name": "旧部门",
                "role": "student",
                "grade": "高一",
                "room": "1班",
                "department": "新疆籍学生联合会",
                "titles": ["主席"],
            },
        )
        self.assertEqual(res.status_code, 422)

        # Removed duty 班长 rejected in create, batch, CSV
        res = admin.post(
            "/api/accounts",
            json={
                "username": "stu_monitor",
                "name": "测试班长",
                "role": "student",
                "grade": "高一",
                "room": "1班",
                "department": "新疆籍学生自管会",
                "titles": ["班长"],
            },
        )
        self.assertEqual(res.status_code, 422)
        res = admin.post(
            "/api/accounts/batch",
            json={"ids": [4], "action": "duties", "duties": ["班长"]},
        )
        self.assertEqual(res.status_code, 422)
        res = admin.post(
            "/api/accounts/import",
            json={
                "csv": "账号,姓名,角色,年级,班级,可管理学生账号,职务\nstu_csv1,甲,学生,高一,1班,否,班长\n"
            },
        )
        self.assertEqual(res.status_code, 422)

        # Valid new department & remaining duties work
        ok = admin.post(
            "/api/accounts",
            json={
                "username": "stu_newdept",
                "name": "自管会成员",
                "role": "student",
                "grade": "高一",
                "room": "1班",
                "department": "新疆籍学生自管会",
                "titles": ["无", "主席", "副部长"],
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        user = ok.json()["user"]
        self.assertEqual(user["department"], "新疆籍学生自管会")
        self.assertEqual(user["titles"], ["主席", "副部长"])

    def test_single_device_login_revokes_previous_session(self):
        dev1 = self.login("student")
        other = self.login("teacher")
        self.assertEqual(dev1.get("/api/me").status_code, 200)

        dev2 = self.login("student")
        self.assertEqual(dev2.get("/api/me").status_code, 200)
        kicked = dev1.get("/api/me")
        self.assertEqual(kicked.status_code, 401)
        self.assertIn("该账号已在其他设备登录", kicked.json().get("detail", ""))
        # Other accounts remain unaffected
        self.assertEqual(other.get("/api/me").status_code, 200)

    def test_weather_ttl_and_single_account_active_toggle(self):
        self.assertEqual(weather.DEFAULT_TTL, 3600.0)
        admin = self.login("admin")
        s_row = self.db.execute("SELECT id FROM users WHERE username='student'").fetchone()
        uid = s_row["id"]
        stu = self.login("student")
        self.assertEqual(stu.get("/api/me").status_code, 200)

        off = admin.patch(
            f"/api/accounts/{uid}",
            json={"name": "示例同学", "grade": "高一", "room": "1班", "active": False},
        )
        self.assertEqual(off.status_code, 200, off.text)
        self.assertEqual(off.json()["active"], 0)
        self.assertEqual(stu.get("/api/me").status_code, 401)

        on = admin.patch(
            f"/api/accounts/{uid}",
            json={"name": "示例同学", "grade": "高一", "room": "1班", "active": True},
        )
        self.assertEqual(on.status_code, 200, on.text)
        self.assertEqual(on.json()["active"], 1)

    def test_granular_permissions_and_student_grants(self):
        admin = self.login("admin")
        expected_keys = {
            "publish",
            "publish_news",
            "publish_notice",
            "publish_form",
            "publish_calendar",
            "publish_scope",
            "notify_individual",
            "reply_feedback",
            "manage_accounts",
            "manage_scope",
            "view_summary",
            "moderate",
            "anti_addiction",
        }
        me_admin = admin.get("/api/me").json()
        self.assertEqual(set(me_admin["perms"].keys()), expected_keys)
        self.assertTrue(me_admin["perms"]["anti_addiction"])

        # Backwards compat in normalize_perms
        legacy_on = normalize_perms({"publish": True}, "student")
        self.assertTrue(
            legacy_on["publish"]
            and legacy_on["publish_news"]
            and legacy_on["publish_notice"]
            and legacy_on["publish_form"]
        )
        legacy_off = normalize_perms({"publish": False}, "teacher")
        self.assertFalse(
            legacy_off["publish"]
            or legacy_off["publish_news"]
            or legacy_off["publish_notice"]
            or legacy_off["publish_form"]
        )

        # Create teacher with ONLY publish_news=True
        res = admin.post(
            "/api/accounts",
            json={
                "username": "t_news_only",
                "name": "新闻老师",
                "password": "Password1234",
                "role": "teacher",
                "perms": {
                    "publish_news": True,
                    "publish_notice": False,
                    "publish_form": False,
                    "publish_scope": "all",
                    "notify_individual": False,
                    "reply_feedback": False,
                    "manage_accounts": False,
                    "manage_scope": "class",
                    "view_summary": True,
                    "moderate": False,
                    "anti_addiction": False,
                },
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        t_uid = res.json()["user"]["id"]
        self.assertTrue(res.json()["user"]["perms"]["publish"])
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (t_uid,))
        t_news = self.login("t_news_only", "Password1234")

        # Can publish news, cannot publish notice or form/survey or schedule notice
        self.assertEqual(
            t_news.post(
                "/api/posts",
                json={
                    "kind": "news",
                    "title": "资讯",
                    "body": "内容",
                    "audience": {"mode": "all"},
                },
            ).status_code,
            201,
        )
        self.assertEqual(
            t_news.post(
                "/api/posts",
                json={
                    "kind": "notice",
                    "title": "通知",
                    "body": "内容",
                    "audience": {"mode": "all"},
                },
            ).status_code,
            403,
        )
        self.assertEqual(
            t_news.post(
                "/api/posts",
                json={
                    "kind": "survey",
                    "title": "问卷",
                    "body": "内容",
                    "audience": {"mode": "all"},
                    "questions": [{"label": "题1", "type": "short"}],
                },
            ).status_code,
            403,
        )
        self.assertEqual(
            t_news.post(
                "/api/scheduled-posts",
                json={
                    "kind": "notice",
                    "title": "定时通知",
                    "body": "内容",
                    "audience": {"mode": "all"},
                    "publish_at": now() + 300,
                },
            ).status_code,
            403,
        )

        # Teacher with publish=False and reply_feedback=True can still reply to feedback
        res = admin.post(
            "/api/accounts",
            json={
                "username": "t_reply_only",
                "name": "答复老师",
                "password": "Password1234",
                "role": "teacher",
                "perms": {
                    "publish_news": False,
                    "publish_notice": False,
                    "publish_form": False,
                    "publish_scope": "all",
                    "reply_feedback": True,
                },
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        tr_uid = res.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (tr_uid,))
        t_reply = self.login("t_reply_only", "Password1234")
        stu = self.login("student")
        fid = stu.post(
            "/api/messages",
            json={"title": "问题", "body": "请问", "teacher": tr_uid},
        ).json()["id"]
        self.assertEqual(
            t_reply.post(
                f"/api/messages/{fid}/reply", json={"body": "已解答"}
            ).status_code,
            200,
        )
        self.assertEqual(
            t_reply.post(
                "/api/posts",
                json={
                    "kind": "notice",
                    "title": "通知",
                    "body": "内容",
                    "audience": {"mode": "all"},
                },
            ).status_code,
            403,
        )

        # Explicitly granted permissions on a student are preserved and active
        res = admin.patch(
            "/api/accounts/4",
            json={
                "name": "林小禾",
                "perms": {
                    "publish_news": True,
                    "publish_notice": False,
                    "publish_form": False,
                    "publish_scope": "class",
                    "anti_addiction": True,
                },
            },
        )
        self.assertEqual(res.status_code, 200, res.text)
        p = res.json()["perms"]
        self.assertTrue(p["publish"])
        self.assertTrue(p["publish_news"])
        self.assertFalse(p["publish_notice"])
        self.assertTrue(p["anti_addiction"])

        stu = self.login("student")
        self.assertEqual(
            stu.post(
                "/api/posts",
                json={
                    "kind": "news",
                    "title": "学生投稿",
                    "body": "班级动态",
                    "audience": {"mode": "class", "grade": "高一", "room": "1班"},
                },
            ).status_code,
            201,
        )
        self.assertEqual(
            stu.post(
                "/api/posts",
                json={
                    "kind": "notice",
                    "title": "无权发通知",
                    "body": "x",
                    "audience": {"mode": "class", "grade": "高一", "room": "1班"},
                },
            ).status_code,
            403,
        )
        self.assertEqual(stu.get("/api/anti-addiction/config").status_code, 200)

    def test_manage_scope_and_non_admin_privilege_ceiling(self):
        admin = self.login("admin")
        # Teacher with manage_accounts=True and manage_scope="grade" needs grade
        bad = admin.post(
            "/api/accounts",
            json={
                "username": "t_bad_mscope",
                "name": "缺年级",
                "role": "teacher",
                "perms": {
                    "manage_accounts": True,
                    "manage_scope": "grade",
                    "publish_scope": "all",
                },
            },
        )
        self.assertEqual(bad.status_code, 422)

        # Grade manager assigned to 高一 1班 with manage_scope="grade" manages all 高一 students
        ok = admin.post(
            "/api/accounts",
            json={
                "username": "t_grade_mgr",
                "name": "年级管理",
                "password": "Password1234",
                "role": "teacher",
                "grade": "高一",
                "room": "1班",
                "perms": {
                    "manage_accounts": True,
                    "manage_scope": "grade",
                    "publish_scope": "class",
                },
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        gm_uid = ok.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (gm_uid,))
        gm = self.login("t_grade_mgr", "Password1234")

        # Can list 高一 2班 student, cannot list 高二 students
        items = gm.get("/api/accounts").json()["items"]
        self.assertTrue(any(u["grade"] == "高一" and u["room"] == "2班" for u in items))
        self.assertTrue(all(u["grade"] == "高一" for u in items))

        # Cannot grant manage_accounts, moderate, or anti_addiction when creating student
        created = gm.post(
            "/api/accounts",
            json={
                "username": "stu_under_gm",
                "name": "受控学生",
                "role": "student",
                "grade": "高一",
                "room": "2班",
                "perms": {
                    "publish_news": True,
                    "publish_scope": "class",
                    "manage_accounts": True,
                    "moderate": True,
                    "anti_addiction": True,
                },
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        perms = created.json()["user"]["perms"]
        self.assertFalse(perms["manage_accounts"])
        self.assertFalse(perms["moderate"])
        self.assertFalse(perms["anti_addiction"])
        self.assertTrue(perms["publish_news"])

    def test_batch_edit_atomic_and_session_invalidation(self):
        admin = self.login("admin")
        stu = self.login("student")
        self.assertEqual(stu.get("/api/me").status_code, 200)

        # Validation errors fail atomically before any write
        bad_pwd = admin.post(
            "/api/accounts/batch-edit",
            json={
                "ids": [4, 5],
                "apply_active": True,
                "active": False,
                "password_mode": "set",
                "password": "short",
            },
        )
        self.assertEqual(bad_pwd.status_code, 422)
        self.assertEqual(
            self.db.execute("SELECT active FROM users WHERE id=4").fetchone()[0], 1
        )

        # Non-admin manager cannot apply_role
        teacher = self.login("teacher")
        self.assertEqual(
            teacher.post(
                "/api/accounts/batch-edit",
                json={"ids": [5], "apply_role": True, "role": "teacher"},
            ).status_code,
            403,
        )

        # Non-admin manager cannot grant anti_addiction/moderate/manage_accounts via batch-edit
        res = teacher.post(
            "/api/accounts/batch-edit",
            json={
                "ids": [5, 6],
                "apply_grade": True,
                "grade": "高二",
                "apply_room": True,
                "room": "2班",
                "apply_department": True,
                "department": "新疆籍学生自管会",
                "titles": ["部长"],
                "apply_perms": True,
                "perms": {
                    "publish_news": True,
                    "publish_scope": "class",
                    "manage_accounts": True,
                    "moderate": True,
                    "anti_addiction": True,
                },
            },
        )
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json()["total"], 2)
        self.assertEqual(res.json()["credentials"], [])

        # Verify updated fields and stripped sensitive perms
        u5 = admin.get("/api/accounts?q=test001").json()["items"][0]
        self.assertEqual((u5["grade"], u5["room"]), ("高二", "2班"))
        self.assertEqual(u5["department"], "新疆籍学生自管会")
        self.assertEqual(u5["titles"], ["部长"])
        self.assertTrue(u5["perms"]["publish_news"])
        self.assertFalse(u5["perms"]["manage_accounts"])
        self.assertFalse(u5["perms"]["moderate"])
        self.assertFalse(u5["perms"]["anti_addiction"])

        # Admin batch-edit with password_mode="reset" invalidates existing sessions
        reset_res = admin.post(
            "/api/accounts/batch-edit",
            json={
                "ids": [4, 5],
                "password_mode": "reset",
                "apply_active": True,
                "active": True,
            },
        )
        self.assertEqual(reset_res.status_code, 200, reset_res.text)
        self.assertEqual(len(reset_res.json()["credentials"]), 2)
        self.assertEqual(stu.get("/api/me").status_code, 401)

        # Admin batch-edit with apply_role=True can convert student -> teacher
        role_res = admin.post(
            "/api/accounts/batch-edit",
            json={
                "ids": [6],
                "apply_role": True,
                "role": "teacher",
                "password_mode": "set",
                "password": "BatchPassword123",
            },
        )
        self.assertEqual(role_res.status_code, 200, role_res.text)
        row6 = self.db.execute("SELECT role,must_change FROM users WHERE id=6").fetchone()
        self.assertEqual(tuple(row6), ("teacher", 1))

    def test_auto_deliver_all_school_notices_on_create_and_import(self):
        admin = self.login("admin")
        # Publish an all-school notice, a class notice, and an all-school news item
        all_notice = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "全校开学通知",
                "body": "全体同学准时返校",
                "audience": {"mode": "all"},
            },
        ).json()
        class_notice = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "高一1班班会",
                "body": "仅1班",
                "audience": {"mode": "class", "grade": "高一", "room": "1班"},
            },
        ).json()
        all_news = admin.post(
            "/api/posts",
            json={
                "kind": "news",
                "title": "校园风光",
                "body": "新闻",
                "audience": {"mode": "all"},
            },
        ).json()
        # Also insert a legacy notice with audience_mode='' and audience='全校学生'
        legacy_pid = self.db.execute(
            """INSERT INTO posts(author,kind,title,subtitle,body,questions,audience,created,total,audience_mode)
               VALUES(1,'notice','历史全校通知','','历史内容','[]','全校学生',?,0,'')""",
            (now(),),
        ).lastrowid

        before_total = self.db.execute(
            "SELECT total FROM posts WHERE id=?", (all_notice["id"],)
        ).fetchone()[0]

        # 1) Create new student via POST /api/accounts
        created = admin.post(
            "/api/accounts",
            json={
                "username": "newstu01",
                "name": "新同学一",
                "password": "Password1234",
                "role": "student",
                "grade": "高三",
                "room": "3班",
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        uid1 = created.json()["user"]["id"]

        # 2) Import new student + teacher via CSV
        csv_text = (
            "账号,姓名,角色,年级,班级,可管理学生账号\n"
            "newstu02,新同学二,学生,高二,2班,否\n"
            "newtch01,新老师一,教师,,,否\n"
        )
        imp = admin.post("/api/accounts/import", json={"csv": csv_text})
        self.assertEqual(imp.status_code, 200, imp.text)
        uid2 = self.db.execute(
            "SELECT id FROM users WHERE username='newstu02'"
        ).fetchone()[0]
        tid1 = self.db.execute(
            "SELECT id FROM users WHERE username='newtch01'"
        ).fetchone()[0]

        for uid in (uid1, uid2):
            received = {
                r[0]
                for r in self.db.execute(
                    "SELECT post FROM recipients WHERE uid=?", (uid,)
                )
            }
            self.assertIn(all_notice["id"], received)
            self.assertIn(legacy_pid, received)
            self.assertNotIn(class_notice["id"], received)
            self.assertNotIn(all_news["id"], received)

        # Teacher does not get student notices
        self.assertEqual(
            self.db.execute(
                "SELECT count(*) FROM recipients WHERE uid=?", (tid1,)
            ).fetchone()[0],
            0,
        )
        # posts.total updated accurately (+2 new students)
        after_total = self.db.execute(
            "SELECT total FROM posts WHERE id=?", (all_notice["id"],)
        ).fetchone()[0]
        self.assertEqual(after_total, before_total + 2)

    def test_anti_addiction_windows_heartbeat_enforcement_and_stats(self):
        admin = self.login("admin")
        teacher = self.login("teacher")
        student = self.login("student")
        guest = TestClient(self.app, headers={"x-hly": "1"})
        self.addCleanup(guest.close)

        # Default config & permission checks
        self.assertEqual(student.get("/api/anti-addiction/config").status_code, 403)
        self.assertEqual(teacher.get("/api/anti-addiction/config").status_code, 403)
        self.assertEqual(teacher.get("/api/anti-addiction/stats").status_code, 403)
        cfg = admin.get("/api/anti-addiction/config").json()
        self.assertTrue(cfg["enabled"])
        self.assertEqual(cfg["daily_limit_minutes"], 30)
        self.assertTrue(cfg["weekend_all_day"])
        self.assertEqual(len(cfg["weekday_windows"]), 2)

        # Config validation: overlapping, start>=end, invalid format
        for bad_windows in [
            [{"start": "12:00", "end": "13:30"}, {"start": "13:00", "end": "14:00"}],
            [{"start": "14:00", "end": "13:00"}],
            [{"start": "25:00", "end": "26:00"}],
        ]:
            self.assertEqual(
                admin.put(
                    "/api/anti-addiction/config",
                    json={
                        "enabled": True,
                        "daily_limit_minutes": 30,
                        "weekday_windows": bad_windows,
                        "weekend_all_day": True,
                    },
                ).status_code,
                422,
            )

        # Find a news post and a notice post from demo seed
        news_id = self.db.execute(
            "SELECT id FROM posts WHERE kind='news' AND deleted=0 LIMIT 1"
        ).fetchone()[0]
        notice_id = self.db.execute(
            "SELECT id FROM posts WHERE kind='notice' AND deleted=0 LIMIT 1"
        ).fetchone()[0]

        # 2026-12-28 is Monday
        mon_outside = bj_ts(2026, 12, 28, 15, 0)
        mon_inside = bj_ts(2026, 12, 28, 12, 30)
        sat_afternoon = bj_ts(2026, 12, 26, 15, 0)

        with patch.object(weather, "fetch", return_value=WEATHER_PAYLOAD):
            # Weekday outside window: student blocked from news & weather, allowed on notices
            with patch.object(anti_addiction, "now", return_value=mon_outside):
                st = student.get("/api/anti-addiction/status").json()
                self.assertTrue(st["applies"])
                self.assertFalse(st["allowed"])
                self.assertEqual(st["reason"], "outside_window")
                self.assertEqual(st["next_window"], "17:30-21:00")

                self.assertEqual(student.get("/api/posts?kind=news").status_code, 403)
                self.assertEqual(student.get(f"/api/posts/{news_id}").status_code, 403)
                self.assertEqual(student.get("/api/weather").status_code, 403)

                # Notices, teacher, and unauthenticated guest weather remain unrestricted
                self.assertEqual(student.get("/api/posts?kind=notice").status_code, 200)
                self.assertEqual(student.get(f"/api/posts/{notice_id}").status_code, 200)
                self.assertEqual(guest.get("/api/weather").status_code, 200)
                self.assertEqual(teacher.get("/api/weather").status_code, 200)
                self.assertEqual(teacher.get("/api/posts?kind=news").status_code, 200)

                # Teacher status shows applies=False, allowed=True
                tst = teacher.get("/api/anti-addiction/status").json()
                self.assertFalse(tst["applies"])
                self.assertTrue(tst["allowed"])

            # Weekday inside window: allowed + heartbeat tracks weather & news + burst guard
            with patch.object(anti_addiction, "now", return_value=mon_inside):
                self.assertEqual(student.get("/api/posts?kind=news").status_code, 200)
                self.assertEqual(student.get(f"/api/posts/{news_id}").status_code, 200)
                self.assertEqual(student.get("/api/weather").status_code, 200)

                hb1 = student.post(
                    "/api/anti-addiction/heartbeat",
                    json={"section": "news", "seconds": 30},
                ).json()
                self.assertEqual(hb1["news_seconds"], 30)
                self.assertEqual(hb1["used_seconds"], 30)

                # Rapid burst (< 2s) ignored
                hb_dup = student.post(
                    "/api/anti-addiction/heartbeat",
                    json={"section": "news", "seconds": 30},
                ).json()
                self.assertEqual(hb_dup["news_seconds"], 30)

            # Advance 5s -> accepted
            with patch.object(anti_addiction, "now", return_value=mon_inside + 5):
                hb2 = student.post(
                    "/api/anti-addiction/heartbeat",
                    json={"section": "weather", "seconds": 40},
                ).json()
                self.assertEqual(hb2["weather_seconds"], 40)
                self.assertEqual(hb2["used_seconds"], 70)

            # Reduce daily limit to 1 minute -> limit_reached immediately (70 >= 60)
            updated_cfg = admin.put(
                "/api/anti-addiction/config",
                json={
                    "enabled": True,
                    "daily_limit_minutes": 1,
                    "weekday_windows": [
                        {"start": "17:30", "end": "21:00"},
                        {"start": "12:00", "end": "13:30"},
                    ],
                    "weekend_all_day": True,
                },
            ).json()
            # Windows sorted cleanly
            self.assertEqual(
                updated_cfg["weekday_windows"],
                [
                    {"start": "12:00", "end": "13:30"},
                    {"start": "17:30", "end": "21:00"},
                ],
            )

            with patch.object(anti_addiction, "now", return_value=mon_inside + 10):
                st_lim = student.get("/api/anti-addiction/status").json()
                self.assertFalse(st_lim["allowed"])
                self.assertEqual(st_lim["reason"], "limit_reached")
                self.assertEqual(st_lim["remaining_seconds"], 0)
                self.assertEqual(student.get("/api/posts?kind=news").status_code, 403)
                self.assertEqual(student.get("/api/weather").status_code, 403)

            # Stats endpoint reports accurate usage for 2026-12-28
            stats = admin.get(
                "/api/anti-addiction/stats",
                params={"day": "2026-12-28", "days": 7, "q": "林小禾"},
            ).json()
            self.assertEqual(stats["day"], "2026-12-28")
            self.assertEqual(stats["days"], 7)
            self.assertEqual(stats["summary"]["active_students"], 1)
            self.assertEqual(stats["summary"]["today_total_sec"], 70)
            self.assertEqual(stats["summary"]["range_total_sec"], 70)
            self.assertEqual(len(stats["items"]), 1)
            item = stats["items"][0]
            self.assertEqual(item["today_weather_sec"], 40)
            self.assertEqual(item["today_news_sec"], 30)
            self.assertEqual(item["today_total_sec"], 70)

            # Weekend respects weekend_all_day (fresh day 2026-12-26 with 0 usage)
            with patch.object(anti_addiction, "now", return_value=sat_afternoon):
                st_sat = student.get("/api/anti-addiction/status").json()
                self.assertTrue(st_sat["is_weekend"])
                self.assertTrue(st_sat["allowed"])
                self.assertEqual(student.get("/api/weather").status_code, 200)

                admin.put(
                    "/api/anti-addiction/config",
                    json={
                        "enabled": True,
                        "daily_limit_minutes": 30,
                        "weekday_windows": [{"start": "12:00", "end": "13:30"}],
                        "weekend_all_day": False,
                    },
                ).raise_for_status()
                st_sat_off = student.get("/api/anti-addiction/status").json()
                self.assertFalse(st_sat_off["allowed"])
                self.assertEqual(st_sat_off["reason"], "outside_window")

    def test_password_min_length_is_six(self):
        admin = self.login("admin")
        # 5-char passwords must be rejected on create, patch, batch-edit, and /api/password
        bad_create = admin.post(
            "/api/accounts",
            json={
                "username": "pwd6test",
                "name": "六位测试生",
                "password": "12345",
                "role": "student",
                "grade": "高一",
                "room": "1班",
            },
        )
        self.assertEqual(bad_create.status_code, 422, bad_create.text)

        ok_create = admin.post(
            "/api/accounts",
            json={
                "username": "pwd6test",
                "name": "六位测试生",
                "password": "abc123",
                "role": "student",
                "grade": "高一",
                "room": "1班",
            },
        )
        self.assertEqual(ok_create.status_code, 201, ok_create.text)
        uid = ok_create.json()["user"]["id"]

        bad_patch = admin.patch(
            f"/api/accounts/{uid}",
            json={"name": "六位测试生", "password": "12345"},
        )
        self.assertEqual(bad_patch.status_code, 422, bad_patch.text)
        ok_patch = admin.patch(
            f"/api/accounts/{uid}",
            json={"name": "六位测试生", "password": "def456"},
        )
        self.assertEqual(ok_patch.status_code, 200, ok_patch.text)

        bad_batch = admin.post(
            "/api/accounts/batch-edit",
            json={"ids": [uid], "password_mode": "set", "password": "12345"},
        )
        self.assertEqual(bad_batch.status_code, 422, bad_batch.text)
        ok_batch = admin.post(
            "/api/accounts/batch-edit",
            json={"ids": [uid], "password_mode": "set", "password": "ghi789"},
        )
        self.assertEqual(ok_batch.status_code, 200, ok_batch.text)

        stu = self.login("pwd6test", "ghi789")
        bad_chg = stu.post("/api/password", json={"old": "ghi789", "new": "12345"})
        self.assertEqual(bad_chg.status_code, 422, bad_chg.text)
        ok_chg = stu.post("/api/password", json={"old": "ghi789", "new": "xyz789"})
        self.assertEqual(ok_chg.status_code, 200, ok_chg.text)
        relogin = self.login("pwd6test", "xyz789")
        self.assertEqual(relogin.get("/api/me").status_code, 200)

    def test_student_with_moderate_can_view_notice_without_500(self):
        admin = self.login("admin")
        created = admin.post(
            "/api/accounts",
            json={
                "username": "modstu1",
                "name": "审核学生",
                "password": "Password1",
                "role": "student",
                "grade": "高二",
                "room": "4班",
                "perms": {
                    "publish_news": True,
                    "publish_notice": True,
                    "publish_form": True,
                    "publish_scope": "all",
                    "notify_individual": True,
                    "reply_feedback": True,
                    "manage_accounts": False,
                    "manage_scope": "class",
                    "view_summary": True,
                    "moderate": True,
                    "anti_addiction": False,
                },
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        mod_uid = created.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (mod_uid,))
        self.db.commit()

        pub = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "全校通知测试",
                "body": "正文内容",
                "audience": {"mode": "all"},
            },
        )
        self.assertEqual(pub.status_code, 201, pub.text)
        pid = pub.json()["id"]

        mod_stu = self.login("modstu1", "Password1")
        detail_res = mod_stu.get(f"/api/posts/{pid}")
        self.assertEqual(detail_res.status_code, 200, detail_res.text)
        self.assertEqual(detail_res.json()["is_recipient"], 1)
        read_res = mod_stu.post(f"/api/posts/{pid}/read")
        self.assertEqual(read_res.status_code, 200, read_res.text)

        # Regular student still must not receive aggregate stats
        reg_stu = self.login("student")
        reg_res = reg_stu.get(f"/api/posts/{pid}")
        self.assertEqual(reg_res.status_code, 200, reg_res.text)
        for hidden in ("total", "reads", "submitted"):
            self.assertNotIn(hidden, reg_res.json())

    def test_admin_delete_and_batch_delete_accounts(self):
        admin = self.login("admin")
        admin_id = admin.get("/api/me").json()["id"]
        teacher = self.login("teacher")

        # Create student & teacher accounts to delete
        s1 = admin.post(
            "/api/accounts",
            json={
                "username": "del_stu_1",
                "name": "待删学生1",
                "password": "Password1",
                "role": "student",
                "grade": "高一",
                "room": "1班",
            },
        ).json()["user"]["id"]
        s2 = admin.post(
            "/api/accounts",
            json={
                "username": "del_stu_2",
                "name": "待删学生2",
                "password": "Password1",
                "role": "student",
                "grade": "高一",
                "room": "1班",
            },
        ).json()["user"]["id"]
        t1 = admin.post(
            "/api/accounts",
            json={
                "username": "del_tch_1",
                "name": "待删老师1",
                "password": "Password1",
                "role": "teacher",
                "grade": "",
                "room": "",
            },
        ).json()["user"]["id"]
        self.db.execute(
            "UPDATE users SET must_change=0 WHERE id IN (?,?,?)", (s1, s2, t1)
        )
        self.db.commit()

        # Publish notice to all students and mark s1 read so totals must recalc
        n_id = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "删号统计测试",
                "body": "正文",
                "audience": {"mode": "all"},
            },
        ).json()["id"]
        before_total = self.db.execute(
            "SELECT total FROM posts WHERE id=?", (n_id,)
        ).fetchone()[0]
        c_s1 = self.login("del_stu_1", "Password1")
        c_s1.post(f"/api/posts/{n_id}/read")
        # Create feedback + usage + authored post + media + scheduled post
        teacher_id = teacher.get("/api/me").json()["id"]
        c_s1.post(
            "/api/messages",
            json={"title": "学生反馈", "body": "内容", "teacher": teacher_id},
        )
        self.db.execute(
            "INSERT INTO student_usage_daily(uid,day,weather_sec,news_sec,last_beat) VALUES(?,?,?,?,?)",
            (s1, "2026-12-27", 10, 20, now()),
        )
        self.db.commit()

        c_t1 = self.login("del_tch_1", "Password1")
        c_t1.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "待删老师发的通知",
                "body": "内容",
                "audience": {"mode": "all"},
            },
        )

        # Non-admin manager cannot delete
        self.db.execute(
            "UPDATE users SET manager=1 WHERE id=?", (teacher_id,)
        )
        self.db.commit()
        teacher_mgr = self.login("teacher")
        self.assertEqual(teacher_mgr.delete(f"/api/accounts/{s1}").status_code, 403)
        self.assertEqual(
            teacher_mgr.post("/api/accounts/batch-delete", json={"ids": [s2]}).status_code,
            403,
        )

        # Admin cannot delete self or another admin
        self.assertEqual(admin.delete(f"/api/accounts/{admin_id}").status_code, 403)
        other_adm = self.db.execute(
            "SELECT id FROM users WHERE role='admin' AND id<>? LIMIT 1", (admin_id,)
        ).fetchone()
        if other_adm:
            self.assertEqual(
                admin.delete(f"/api/accounts/{other_adm[0]}").status_code, 403
            )

        # Single delete s1 succeeds and recalculates post totals/reads
        d1 = admin.delete(f"/api/accounts/{s1}")
        self.assertEqual(d1.status_code, 200, d1.text)
        after_row = self.db.execute(
            "SELECT total, reads FROM posts WHERE id=?", (n_id,)
        ).fetchone()
        self.assertEqual(after_row[0], before_total - 1)
        self.assertEqual(after_row[1], 0)
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM users WHERE id=?", (s1,)).fetchone()[0],
            0,
        )
        # Old session kicked
        self.assertEqual(c_s1.get("/api/me").status_code, 401)

        # Batch delete rejects mixing admin ID atomically
        bad_batch = admin.post(
            "/api/accounts/batch-delete", json={"ids": [s2, admin_id]}
        )
        self.assertEqual(bad_batch.status_code, 403)
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM users WHERE id=?", (s2,)).fetchone()[0],
            1,
        )

        # Batch delete s2 and t1 succeeds atomically
        ok_batch = admin.post("/api/accounts/batch-delete", json={"ids": [s2, t1]})
        self.assertEqual(ok_batch.status_code, 200, ok_batch.text)
        self.assertEqual(ok_batch.json()["deleted"], 2)
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM users WHERE id IN (?,?)", (s2, t1)
            ).fetchone()[0],
            0,
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM posts WHERE author=?", (t1,)).fetchone()[0],
            0,
        )

    def test_admin_notice_to_all_teachers_and_all_admins(self):
        admin = self.login("admin")
        teacher = self.login("teacher")

        # Non-admin rejected for teachers/admins audience
        self.assertEqual(
            teacher.post("/api/audience", json={"mode": "teachers"}).status_code, 403
        )
        self.assertEqual(
            teacher.post("/api/audience", json={"mode": "admins"}).status_code, 403
        )
        # Non-notice kind rejected for teachers/admins audience
        self.assertEqual(
            admin.post(
                "/api/posts",
                json={
                    "kind": "news",
                    "title": "非通知",
                    "body": "内容",
                    "audience": {"mode": "teachers"},
                },
            ).status_code,
            422,
        )

        aud_t = admin.post("/api/audience", json={"mode": "teachers"})
        self.assertEqual(aud_t.status_code, 200, aud_t.text)
        expected_teachers = self.db.execute(
            "SELECT COUNT(*) FROM users WHERE active=1 AND role='teacher'"
        ).fetchone()[0]
        self.assertEqual(aud_t.json()["total"], expected_teachers)

        aud_a = admin.post("/api/audience", json={"mode": "admins"})
        self.assertEqual(aud_a.status_code, 200, aud_a.text)
        expected_admins = self.db.execute(
            "SELECT COUNT(*) FROM users WHERE active=1 AND role='admin'"
        ).fetchone()[0]
        self.assertEqual(aud_a.json()["total"], expected_admins)

        pub_t = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "全体教师会议",
                "body": "请准时参加",
                "audience": {"mode": "teachers"},
            },
        )
        self.assertEqual(pub_t.status_code, 201, pub_t.text)
        tid_post = pub_t.json()["id"]

        pub_a = admin.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "管理员内部协调",
                "body": "系统检查",
                "audience": {"mode": "admins"},
            },
        )
        self.assertEqual(pub_a.status_code, 201, pub_a.text)
        aid_post = pub_a.json()["id"]

        # Teacher sees unread notice in home + inbox, can read it, cannot edit/delete/view results
        home_t = teacher.get("/api/home").json()
        self.assertEqual(home_t["notices"], 1)
        inbox_t = teacher.get("/api/posts?kind=notice&box=inbox").json()
        self.assertEqual([r["id"] for r in inbox_t], [tid_post])
        detail_t = teacher.get(f"/api/posts/{tid_post}")
        self.assertEqual(detail_t.status_code, 200, detail_t.text)
        self.assertEqual(detail_t.json()["is_recipient"], 1)
        for hidden in ("total", "reads", "submitted"):
            self.assertNotIn(hidden, detail_t.json())
        self.assertEqual(
            teacher.get(f"/api/posts/{tid_post}/results").status_code, 403
        )
        self.assertEqual(teacher.delete(f"/api/posts/{tid_post}").status_code, 403)
        self.assertEqual(
            teacher.post(f"/api/posts/{tid_post}/read").status_code, 200
        )
        self.assertEqual(teacher.get("/api/home").json()["notices"], 0)
        # Teacher cannot see admins-only notice
        self.assertEqual(teacher.get(f"/api/posts/{aid_post}").status_code, 404)

        # Admin sees admins-only notice in home + inbox
        self.assertEqual(admin.get("/api/home").json()["notices"], 1)
        inbox_a = admin.get("/api/posts?kind=notice&box=inbox").json()
        self.assertEqual([r["id"] for r in inbox_a], [aid_post])

    def test_student_publisher_flow_and_media_restrictions(self):
        admin = self.login("admin", "DemoOnly2026")
        res = admin.post(
            "/api/accounts",
            json={
                "username": "stu_pub1",
                "name": "自管会同学",
                "password": "Password1234",
                "role": "student",
                "grade": "高一",
                "room": "1班",
                "department": "新疆籍学生自管会",
                "titles": ["部长"],
                "perms": {
                    "publish_notice": True,
                    "publish_news": True,
                    "publish_form": True,
                    "publish_scope": "all",
                    "notify_individual": True,
                    "view_summary": True,
                },
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        sp_uid = res.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (sp_uid,))

        sp = self.login("stu_pub1", "Password1234")
        plain_stu = self.login("student")

        # txt / csv / mp4 rejected (415), pdf accepted (201)
        for mime in ("text/plain", "text/csv", "video/mp4"):
            self.assertEqual(
                sp.post("/api/media", content=b"abc", headers={"content-type": mime}).status_code,
                415,
            )
        pdf_up = sp.post(
            "/api/media",
            content=b"%PDF-1.4\n%%EOF",
            headers={"content-type": "application/pdf"},
        )
        self.assertEqual(pdf_up.status_code, 201, pdf_up.text)
        pdf_id = pdf_up.json()["id"]

        # Student publisher can publish notice, list sent posts, inspect own stats, edit & delete
        pub = sp.post(
            "/api/posts",
            json={
                "kind": "notice",
                "title": "自管会周日例会",
                "body": "请高一同学按时到场",
                "media": [pdf_id],
                "audience": {"mode": "all"},
            },
        )
        self.assertEqual(pub.status_code, 201, pub.text)
        pid = pub.json()["id"]

        sent = sp.get("/api/posts?kind=notice&box=sent")
        self.assertEqual(sent.status_code, 200, sent.text)
        self.assertIn(pid, [r["id"] for r in sent.json()])

        own_detail = sp.get(f"/api/posts/{pid}")
        self.assertEqual(own_detail.status_code, 200, own_detail.text)
        self.assertIn("total", own_detail.json())
        self.assertIn("reads", own_detail.json())

        # Ordinary student cannot see stats on the same post
        peer_detail = plain_stu.get(f"/api/posts/{pid}")
        self.assertEqual(peer_detail.status_code, 200, peer_detail.text)
        for hidden in ("total", "reads", "submitted"):
            self.assertNotIn(hidden, peer_detail.json())

        # Student publisher can view results, statistics, xlsx and recall own post
        self.assertEqual(sp.get(f"/api/posts/{pid}/results").status_code, 200)
        self.assertEqual(sp.get(f"/api/posts/{pid}/statistics").status_code, 200)
        self.assertEqual(sp.get(f"/api/posts/{pid}/results.xlsx").status_code, 200)
        rev = own_detail.json()["revision"]
        self.assertEqual(sp.delete(f"/api/posts/{pid}?revision={rev}").status_code, 200)

    def test_admin_group_chat(self):
        import admin_store
        from db import password_hash

        admin1 = self.login("admin", "DemoOnly2026")
        admin_store.register(
            self.db, "admin_co", "协管老师", password_hash("Password1234")
        )
        admin2 = self.login("admin_co", "Password1234")
        teacher = self.login("teacher")
        student = self.login("student")

        # Non-admins strictly blocked
        for client in (teacher, student):
            self.assertEqual(client.get("/api/admin-chat/messages").status_code, 403)
            self.assertEqual(
                client.post("/api/admin-chat/messages", json={"body": "hi"}).status_code,
                403,
            )

        # Admin1 sends, Admin2 receives and replies, Admin2 recalls own only
        m1 = admin1.post("/api/admin-chat/messages", json={"body": "今晚八点检查服务器"})
        self.assertEqual(m1.status_code, 201, m1.text)
        m1_id = m1.json()["id"]

        list_a2 = admin2.get("/api/admin-chat/messages")
        self.assertEqual(list_a2.status_code, 200, list_a2.text)
        data = list_a2.json()
        self.assertEqual(len(data["messages"]), 1)
        self.assertEqual(data["messages"][0]["body"], "今晚八点检查服务器")
        self.assertGreaterEqual(len(data["members"]), 2)

        m2 = admin2.post("/api/admin-chat/messages", json={"body": "收到，准备就绪"})
        self.assertEqual(m2.status_code, 201, m2.text)
        m2_id = m2.json()["id"]

        # Incremental pull after m1_id returns only m2
        inc = admin1.get(f"/api/admin-chat/messages?after={m1_id}").json()
        self.assertEqual([x["id"] for x in inc["messages"]], [m2_id])

        # Admin2 cannot recall Admin1's message, can recall own
        self.assertEqual(
            admin2.delete(f"/api/admin-chat/messages/{m1_id}").status_code, 403
        )
        self.assertEqual(
            admin2.delete(f"/api/admin-chat/messages/{m2_id}").status_code, 200
        )

        inc_after_recall = admin1.get(f"/api/admin-chat/messages?after={m2_id}").json()
        self.assertIn(m2_id, inc_after_recall["recalled_ids"])

        # E2EE opaque ciphertext (> 2000 chars) accepted verbatim & neutral audit action
        cipher = "enc1:AAAAAAAAAAAAAAAA:" + ("A" * 2400)
        mc = admin1.post("/api/admin-chat/messages", json={"body": cipher})
        self.assertEqual(mc.status_code, 201, mc.text)
        mc_id = mc.json()["id"]
        self.assertEqual(mc.json()["body"], cipher)
        act = self.db.execute(
            "SELECT action FROM audit WHERE subject=? ORDER BY id DESC LIMIT 1", (str(mc_id),)
        ).fetchone()[0]
        self.assertEqual(act, "sync_put")
        self.assertEqual(admin1.delete(f"/api/admin-chat/messages/{mc_id}").status_code, 200)
        act_del = self.db.execute(
            "SELECT action FROM audit WHERE subject=? ORDER BY id DESC LIMIT 1", (str(mc_id),)
        ).fetchone()[0]
        self.assertEqual(act_del, "sync_del")

    def test_static_cache_headers_and_service_worker(self):
        client = TestClient(self.app, headers={"x-hly": "1"})
        sw = client.get("/sw.js")
        self.assertEqual(sw.status_code, 200)
        self.assertEqual(sw.headers.get("cache-control"), "no-cache")
        self.assertIn("worker-src 'self'", sw.headers.get("content-security-policy", ""))

        from main import APP_VERSION

        root_res = client.get("/")
        self.assertEqual(root_res.status_code, 200)
        self.assertEqual(root_res.headers.get("cache-control"), "no-cache")
        self.assertIn(f"v={APP_VERSION}", root_res.text)

        js_res = client.get("/static/app.js?v=1.6.6")
        self.assertEqual(js_res.status_code, 200)
        self.assertIn("immutable", js_res.headers.get("cache-control", ""))

        img_res = client.get("/static/theme-modu-light.webp")
        self.assertEqual(img_res.status_code, 200)
        self.assertIn("immutable", img_res.headers.get("cache-control", ""))

        cfg_res = client.get("/api/config")
        self.assertEqual(cfg_res.status_code, 200)
        self.assertEqual(cfg_res.headers.get("cache-control"), "private, no-store")
        self.assertEqual(cfg_res.json().get("version"), APP_VERSION)

    def test_calendar_personal_scope_time_and_teacher_forms(self):
        admin = self.login("admin")
        teacher = self.login("teacher")
        stu = self.login("student")

        # Create a second student in the same class to test personal visibility isolation
        res = admin.post(
            "/api/accounts",
            json={
                "username": "stu_peer",
                "name": "同班同学",
                "password": "Password1234",
                "role": "student",
                "grade": "高一",
                "room": "1班",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        peer_id = res.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (peer_id,))
        peer = self.login("stu_peer", "Password1234")

        # Student without publish_calendar can create personal todo with time
        r_self = stu.post(
            "/api/calendar",
            json={
                "title": "交数学作业",
                "event_date": "2026-12-29",
                "event_time": "14:30",
                "scope_mode": "self",
            },
        )
        self.assertEqual(r_self.status_code, 201, r_self.text)
        ev_self = r_self.json()
        self.assertEqual(ev_self["scope_mode"], "self")
        self.assertEqual(ev_self["event_time"], "14:30")
        self.assertEqual(ev_self["scope_label"], "仅自己可见")

        # Peer student cannot see it; author can
        stu_list = stu.get("/api/calendar?month=2026-12").json()
        peer_list = peer.get("/api/calendar?month=2026-12").json()
        self.assertTrue(any(e["id"] == ev_self["id"] for e in stu_list))
        self.assertFalse(any(e["id"] == ev_self["id"] for e in peer_list))
        self.assertEqual(admin.delete(f"/api/calendar/{ev_self['id']}").status_code, 403)

        # Student without publish_calendar cannot publish public scope
        r_bad = stu.post(
            "/api/calendar",
            json={
                "title": "越权全校活动",
                "event_date": "2026-12-29",
                "scope_mode": "all",
            },
        )
        self.assertEqual(r_bad.status_code, 403)

        # Admin publishes teacher-only calendar event
        r_tch_ev = admin.post(
            "/api/calendar",
            json={
                "title": "教研例会",
                "event_date": "2026-12-29",
                "event_time": "16:00",
                "kind": "meeting",
                "scope_mode": "teachers",
            },
        )
        self.assertEqual(r_tch_ev.status_code, 201, r_tch_ev.text)
        tch_ev_id = r_tch_ev.json()["id"]
        self.assertTrue(any(e["id"] == tch_ev_id for e in teacher.get("/api/calendar?month=2026-12").json()))
        self.assertFalse(any(e["id"] == tch_ev_id for e in stu.get("/api/calendar?month=2026-12").json()))

        # Admin sends a form to all teachers; teacher sees it in inbox and submits
        r_form = admin.post(
            "/api/posts",
            json={
                "kind": "form",
                "title": "教师值班确认表",
                "body": "请各位老师确认",
                "audience": {"mode": "teachers"},
                "questions": [{"label": "是否参加", "type": "single", "options": ["是", "否"], "required": True}],
            },
        )
        self.assertEqual(r_form.status_code, 201, r_form.text)
        fid = r_form.json()["id"]
        t_home = teacher.get("/api/home").json()
        self.assertGreaterEqual(t_home.get("forms_pending", 0), 1)
        t_inbox = teacher.get("/api/posts?kind=tools&box=inbox").json()
        self.assertTrue(any(p["id"] == fid for p in t_inbox))
        r_sub = teacher.post(
            f"/api/posts/{fid}/submit",
            json={"answers": ["是"], "revision": 1},
        )
        self.assertEqual(r_sub.status_code, 200, r_sub.text)
        results = admin.get(f"/api/posts/{fid}/results").json()
        self.assertTrue(any(x["answers"] == ["是"] for x in results))

    def test_oss_storage_presign_and_redirect(self):
        from storage import OssClient, Storage

        class FakeOss(OssClient):
            def __init__(self):
                super().__init__(
                    bucket="jszxdoc",
                    endpoint="oss-cn-shanghai-internal.aliyuncs.com",
                    access_key="LTAI_TEST_KEY",
                    secret_key="TEST_SECRET",
                    prefix="media/",
                    sign_ttl=300,
                )
                self.objects = {}

            def put(self, key, content, mime):
                self.objects[self._obj_key(key)] = (bytes(content), mime)

            def delete(self, key):
                self.objects.pop(self._obj_key(key), None)

        fake = FakeOss()
        oss_storage = Storage(self.app.state.root, oss=fake)
        self.assertEqual(oss_storage.default, "oss")
        self.assertEqual(
            oss_storage.public_origin, "https://jszxdoc.oss-cn-shanghai.aliyuncs.com"
        )
        oss_app = create_app(self.app.state.root, demo=False, secure=False, storage=oss_storage)
        client = TestClient(oss_app, headers={"x-hly": "1"})
        admin = TestClient(oss_app, headers={"x-hly": "1"})
        res_login = admin.post(
            "/api/login", json={"username": "admin", "password": "DemoOnly2026"}
        )
        self.assertEqual(res_login.status_code, 200, res_login.text)
        pdf = b"%PDF-1.4\n%%EOF"
        up = admin.post(
            "/api/media",
            content=pdf,
            headers={"content-type": "application/pdf"},
        )
        self.assertEqual(up.status_code, 201, up.text)
        ident = up.json()["id"]
        self.assertIn(f"media/{ident}", fake.objects)

        dl = admin.get(f"/api/media/{ident}", follow_redirects=False)
        self.assertEqual(dl.status_code, 302)
        loc = dl.headers.get("location", "")
        self.assertTrue(
            loc.startswith(f"https://jszxdoc.oss-cn-shanghai.aliyuncs.com/media/{ident}?OSSAccessKeyId=LTAI_TEST_KEY&Expires=")
        )
        self.assertIn("&Signature=", loc)
        csp = dl.headers.get("content-security-policy", "")
        self.assertIn("https://jszxdoc.oss-cn-shanghai.aliyuncs.com", csp)
        self.assertEqual(dl.headers.get("cache-control"), "private, no-store")
        # Clean up draft
        self.assertEqual(admin.delete(f"/api/media/{ident}").status_code, 200)
        self.assertNotIn(f"media/{ident}", fake.objects)
        # Ensure normal client without auth is blocked
        self.assertEqual(client.get(f"/api/media/{ident}").status_code, 401)

    def test_api_etag_304_conditional_cache(self):
        admin = self.login("admin")
        # Non-cacheable endpoints keep private, no-store and no ETag
        me_res = admin.get("/api/me")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.headers.get("cache-control"), "private, no-store")
        self.assertIsNone(me_res.headers.get("etag"))

        cfg_res = admin.get("/api/config")
        self.assertEqual(cfg_res.status_code, 200)
        self.assertEqual(cfg_res.headers.get("cache-control"), "private, no-store")
        self.assertIsNone(cfg_res.headers.get("etag"))

        # Cacheable endpoints emit ETag and answer 304 on match
        r1 = admin.get("/api/posts?kind=news")
        self.assertEqual(r1.status_code, 200)
        etag1 = r1.headers.get("etag")
        self.assertTrue(etag1 and etag1.startswith('W/"'))
        self.assertEqual(r1.headers.get("cache-control"), "private, no-cache")

        r2 = admin.get("/api/posts?kind=news", headers={"If-None-Match": etag1})
        self.assertEqual(r2.status_code, 304)
        self.assertEqual(r2.content, b"")

        # Publishing a new post immediately changes ETag and returns 200
        pub = admin.post(
            "/api/posts",
            json={
                "kind": "news",
                "title": "缓存失效校验资讯",
                "body": "正文内容",
                "audience": {"mode": "all"},
            },
        )
        self.assertEqual(pub.status_code, 201, pub.text)
        r3 = admin.get("/api/posts?kind=news", headers={"If-None-Match": etag1})
        self.assertEqual(r3.status_code, 200)
        self.assertNotEqual(r3.headers.get("etag"), etag1)
        self.assertTrue(any(p["title"] == "缓存失效校验资讯" for p in r3.json()))

    def test_session_30d_ttl_and_sliding_renewal(self):
        client = TestClient(self.app, headers={"x-hly": "1"})
        self.addCleanup(client.close)
        before = int(time.time())
        login_res = client.post(
            "/api/login", json={"username": "admin", "password": "DemoOnly2026"}
        )
        self.assertEqual(login_res.status_code, 200, login_res.text)
        set_cookie = login_res.headers.get("set-cookie", "")
        self.assertIn("Max-Age=2592000", set_cookie)
        tok = client.cookies.get("hly")
        self.assertTrue(tok)
        tok_digest = accounts.digest(tok)
        exp = self.db.execute(
            "SELECT expires FROM sessions WHERE digest=?", (tok_digest,)
        ).fetchone()[0]
        self.assertGreaterEqual(exp, before + 2592000 - 10)
        self.assertLessEqual(exp, before + 2592000 + 10)

        # Within 24h: throttled, no Set-Cookie renewal
        r_now = client.get("/api/me")
        self.assertEqual(r_now.status_code, 200)
        self.assertNotIn("hly=", r_now.headers.get("set-cookie", ""))

        # Simulate 20 days elapsed (10 days remaining): auto-renews to 30 days
        mid_ts = int(time.time())
        self.db.execute(
            "UPDATE sessions SET expires=? WHERE digest=?",
            (mid_ts + 10 * 86400, tok_digest),
        )
        self.db.commit()
        r_renew = client.get("/api/me")
        self.assertEqual(r_renew.status_code, 200)
        renew_cookie = r_renew.headers.get("set-cookie", "")
        self.assertIn("hly=", renew_cookie)
        self.assertIn("Max-Age=2592000", renew_cookie)
        new_exp = self.db.execute(
            "SELECT expires FROM sessions WHERE digest=?", (tok_digest,)
        ).fetchone()[0]
        self.assertGreaterEqual(new_exp, mid_ts + 2592000 - 10)

        # Expired session rejected with 401 and no Set-Cookie
        self.db.execute(
            "UPDATE sessions SET expires=? WHERE digest=?",
            (int(time.time()) - 10, tok_digest),
        )
        self.db.commit()
        r_exp = client.get("/api/me")
        self.assertEqual(r_exp.status_code, 401)
        self.assertNotIn("hly=", r_exp.headers.get("set-cookie", ""))

    def test_form_results_sort_submitted_first(self):
        admin = self.login("admin")
        # Create a high-uid student who will submit the form
        created = admin.post(
            "/api/accounts",
            json={
                "username": "highuid_stu",
                "name": "高ID提交生",
                "password": "Password1",
                "role": "student",
                "grade": "高三",
                "room": "1班",
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        high_uid = created.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (high_uid,))
        self.db.commit()

        pub = admin.post(
            "/api/posts",
            json={
                "kind": "form",
                "title": "排序校验问卷",
                "body": "请填写",
                "audience": {"mode": "all"},
                "questions": [
                    {
                        "type": "short",
                        "label": "你的建议",
                        "required": True,
                        "options": [],
                    }
                ],
            },
        )
        self.assertEqual(pub.status_code, 201, pub.text)
        pid = pub.json()["id"]

        stu = self.login("highuid_stu", "Password1")
        sub = stu.post(
            f"/api/posts/{pid}/submit",
            json={"answers": ["反馈很好"], "revision": 1},
        )
        self.assertEqual(sub.status_code, 200, sub.text)

        res = admin.get(f"/api/posts/{pid}/results?offset=0")
        self.assertEqual(res.status_code, 200, res.text)
        rows = res.json()
        self.assertGreaterEqual(len(rows), 2)
        self.assertEqual(rows[0]["username"], "highuid_stu")
        self.assertIsNotNone(rows[0]["sent_at"])
        self.assertEqual(rows[0]["answers"], ["反馈很好"])

    def test_admin_feedback_hidden_from_teachers_and_moderators(self):
        import admin_store
        from db import password_hash

        admin1 = self.login("admin")
        # Create a second admin via admin_store, a regular teacher, and a teacher with moderate perm
        admin_store.register(
            self.db, "admin_two", "管理员二号", password_hash("Password1234")
        )

        tm_res = admin1.post(
            "/api/accounts",
            json={
                "username": "mod_teacher",
                "name": "审核老师",
                "password": "Password1",
                "role": "teacher",
                "grade": "",
                "room": "",
                "perms": {
                    "publish": True,
                    "publish_notice": True,
                    "publish_news": True,
                    "publish_form": True,
                    "publish_calendar": True,
                    "notify_individual": True,
                    "reply_feedback": True,
                    "view_summary": True,
                    "moderate": True,
                    "publish_scope": "all",
                },
            },
        )
        self.assertEqual(tm_res.status_code, 201, tm_res.text)
        tm_id = tm_res.json()["user"]["id"]
        self.db.execute("UPDATE users SET must_change=0 WHERE id=?", (tm_id,))
        self.db.commit()

        admin2 = self.login("admin_two", "Password1234")
        teacher = self.login("teacher")
        mod_teacher = self.login("mod_teacher", "Password1")
        stu = self.login("student")

        # Student sends feedback to admin1
        a1_id = admin1.get("/api/me").json()["id"]
        fb_res = stu.post(
            "/api/messages",
            json={"title": "仅管理员私密反馈", "body": "敏感内容", "teacher": a1_id},
        )
        self.assertEqual(fb_res.status_code, 201, fb_res.text)
        fid = fb_res.json()["id"]

        # Both admins see it in /api/messages, /api/home pending, /api/messages/{fid}, /api/moderation/items
        for adm in (admin1, admin2):
            self.assertTrue(any(m["id"] == fid for m in adm.get("/api/messages").json()))
            self.assertGreaterEqual(adm.get("/api/home").json()["pending"], 1)
            self.assertEqual(adm.get(f"/api/messages/{fid}").status_code, 200)
            mod_items = adm.get("/api/moderation/items?kind=feedback").json()["items"]
            self.assertTrue(any(x["id"] == fid for x in mod_items))

        # Regular teacher and moderating teacher MUST NOT see it anywhere
        for tclient in (teacher, mod_teacher):
            self.assertFalse(any(m["id"] == fid for m in tclient.get("/api/messages").json()))
            self.assertEqual(tclient.get(f"/api/messages/{fid}").status_code, 404)
            self.assertEqual(
                tclient.post(f"/api/messages/{fid}/reply", json={"body": "越权回复"}).status_code,
                404,
            )
            self.assertEqual(tclient.delete(f"/api/messages/{fid}").status_code, 403)
        mod_t_items = mod_teacher.get("/api/moderation/items?kind=feedback").json()["items"]
        self.assertFalse(any(x["id"] == fid for x in mod_t_items))

        # Admin2 can reply to feedback addressed to admin1
        rep = admin2.post(f"/api/messages/{fid}/reply", json={"body": "管理员已收到"})
        self.assertEqual(rep.status_code, 200, rep.text)
        reply_pid = rep.json()["id"]
        self.assertEqual(admin2.get(f"/api/posts/{reply_pid}").json()["subtitle"], "管理员回复了你的反馈")

        # Teachers/moderators cannot read the reply post or send followup
        for tclient in (teacher, mod_teacher):
            self.assertEqual(tclient.get(f"/api/posts/{reply_pid}").status_code, 404)
            self.assertEqual(
                tclient.post(f"/api/messages/{fid}/followup", json={"body": "越权追问"}).status_code,
                403,
            )
            self.assertEqual(tclient.delete(f"/api/messages/{fid}/reply").status_code, 403)

    def test_calendar_historic_year_query(self):
        stu = self.login("student")
        res = stu.get("/api/calendar?month=1927-09")
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json(), [])


if __name__ == "__main__":
    unittest.main()
