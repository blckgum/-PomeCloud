"""Read-only search over the signed-in user's existing campus records."""

from fastapi import APIRouter
from pydantic import Field

from accounts import DB, Input, User
from anti_addiction import compute_status
from calendar_api import _event_visible
from publishing import message_list_query

router = APIRouter(prefix="/api")


class SearchTerms(Input):
    q: str = Field(min_length=1, max_length=60)


# POST keeps the query (which may contain private feedback) out of URLs and GET caches.
@router.post("/search")
def search(payload: SearchTerms, db: DB, me: User):
    q = payload.q.strip()
    if not q:
        return []
    uid = me["id"]
    results = []
    # Match titles, publisher or body, but serve only list metadata. Opening a
    # result goes through the usual detail checks and read receipt flow.
    news_allowed = me["role"] != "student" or compute_status(db, me)["allowed"]
    rows = db.execute(
        """SELECT p.id,p.kind,p.title,p.created,u.name AS publisher
           FROM posts p JOIN users u ON u.id=p.author
           WHERE p.deleted=0 AND p.kind IN ('news','notice','form','survey')
             AND (p.kind<>'news' OR ?)
             AND (p.author=? OR (p.review_status='approved' AND EXISTS (
                 SELECT 1 FROM recipients r WHERE r.post=p.id AND r.uid=?)))
             AND (instr(lower(p.title),lower(?)) OR instr(lower(u.name),lower(?))
                  OR instr(lower(p.subtitle),lower(?)) OR instr(lower(p.body),lower(?)))
           ORDER BY p.id DESC LIMIT 36""",
        (news_allowed, uid, uid, q, q, q, q),
    )
    for row in rows:
        results.append(dict(row))

    sql, args = message_list_query(me)
    sql += """ AND (instr(lower(f.title),lower(?)) OR instr(lower(f.body),lower(?))
        OR instr(lower(u.name),lower(?)) OR EXISTS (
          SELECT 1 FROM feedback_replies r WHERE r.feedback_id=f.id
          AND instr(lower(r.body),lower(?))))
        ORDER BY f.id DESC LIMIT 12"""
    for row in db.execute(sql, [*args, q, q, q, q]):
        results.append(dict(id=row["id"], kind="message", title=row["title"],
                            publisher=row["name"], created=row["created"]))

    events = db.execute(
        """SELECT e.id,e.title,e.event_date,e.author,e.scope_mode,e.scope_grade,e.scope_room
           FROM calendar_events e
           WHERE instr(lower(e.title),lower(?)) OR instr(e.event_date,?)
             OR instr(lower(e.location),lower(?)) OR instr(lower(e.note),lower(?))
           ORDER BY e.event_date DESC,e.id DESC""",
        (q, q, q, q),
    )
    visible = 0
    for event in events:
        if _event_visible(dict(event), me):
            results.append(dict(id=event["id"], kind="calendar", title=event["title"], date=event["event_date"]))
            visible += 1
            if visible == 12:
                break
    return results
