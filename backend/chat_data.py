"""Every read and write the concierge chatbot makes, in one place.

chat.py never touches the database directly. Hotel data comes from storage.snapshot() (Postgres, assembled in the shape
js/store.js uses); room availability comes from bookings.availability(), the same function the booking endpoint uses, so
the chatbot never offers a room that booking would refuse. Conversations are stored in chat_conversations /
chat_messages (schema in db.py).
"""
import json
from datetime import date, timedelta

import db, services, storage
import bookings as bk

LIVE = set(bk.LIVE)                       # booking statuses that hold a room
MAX_NIGHTS, MAX_AHEAD_DAYS = bk.MAX_NIGHTS, bk.MAX_AHEAD_DAYS


# ------------------------------------------------------------------ catalogue + prices
def snapshot():
    return storage.snapshot()


def room_price(state, room):
    return (state.get("priceOverrides") or {}).get(room["id"], room["base"])


def room_types(state=None):
    """Active room types with tonight's price (staff price overrides applied)."""
    state = state if state is not None else snapshot()
    return [{**r, "price": room_price(state, r)} for r in services.catalog(state)["rooms"]]


def hotel_info(state=None):
    state = state if state is not None else snapshot()
    cat = services.catalog(state)
    return {"hotel": cat["hotel"], "dishes": cat["dishes"], "settings": state.get("settings") or {},
            "kb": [k for k in (state.get("kb") or []) if k.get("on", True)]}


# ------------------------------------------------------------------ dates + availability
class DateError(ValueError):
    pass


def check_dates(check_in, check_out, today=None):
    """Parse and validate an ISO stay. Returns (date_in, date_out). Raises DateError with a guest-friendly reason."""
    today = today or date.today()
    try:
        a, b = date.fromisoformat(str(check_in)), date.fromisoformat(str(check_out))
    except ValueError:
        raise DateError("dates must be YYYY-MM-DD")
    if a < today: raise DateError(f"check-in {a.isoformat()} is in the past (today is {today.isoformat()})")
    if b <= a: raise DateError("check-out must be after check-in")
    if (b - a).days > MAX_NIGHTS: raise DateError(f"online bookings are limited to {MAX_NIGHTS} nights")
    if a > today + timedelta(days=MAX_AHEAD_DAYS): raise DateError("that date is too far ahead to book")
    return a, b


def _free_counts(a, b, guests):
    with db.get_conn() as conn:
        return bk.availability(conn, a, b, guests)


def availability(check_in, check_out, guests=1, state=None, today=None):
    """Room types that fit `guests`, with free-room counts and stay totals. Raises DateError for bad dates."""
    state = state if state is not None else snapshot()
    a, b = check_dates(check_in, check_out, today)
    nights = (b - a).days
    free = _free_counts(a, b, guests)
    out = []
    for r in room_types(state):
        if r["guests"] < guests: continue
        n = int(free.get(r["id"], 0))
        out.append({"id": r["id"], "name": r["name"], "type": r["type"], "guests": r["guests"], "bed": r.get("bed"),
                    "price_per_night": r["price"], "nights": nights, "stay_total": round(float(r["price"]) * nights, 2),
                    "rooms_left": n, "available": n > 0})
    out.sort(key=lambda x: (not x["available"], x["price_per_night"]))
    return {"check_in": a.isoformat(), "check_out": b.isoformat(), "nights": nights, "guests": guests, "rooms": out}


# ------------------------------------------------------------------ the signed-in guest
def guest_bookings(state, user_id):
    rooms = {r["id"]: r for r in services.catalog(state)["rooms"]}
    bs = [b for b in state.get("bookings", []) if b.get("userId") == user_id]
    return [{"id": b.get("id"), "room": rooms.get(b.get("roomId"), {}).get("name", b.get("roomId")), "roomNo": b.get("roomNo"),
             "checkIn": b.get("checkIn"), "checkOut": b.get("checkOut"), "status": b.get("status"), "paid": bool(b.get("paid"))}
            for b in sorted(bs, key=lambda b: b.get("checkIn", ""), reverse=True)][:10]


# ------------------------------------------------------------------ conversation log (admin review)
def get_conversation(conv_id, user_id):
    """The stored conversation if it exists and belongs to this caller (anonymous ones are claimable only by anonymous callers)."""
    if not isinstance(conv_id, str) or not conv_id or len(conv_id) > 64: return None
    with db.get_conn() as conn:
        row = conn.execute("SELECT id, user_id, memory FROM chat_conversations WHERE id=%s", (conv_id,)).fetchone()
    if not row or (row["user_id"] or None) != (user_id or None): return None
    return {"id": row["id"], "user_id": row["user_id"], "memory": dict(row["memory"] or {})}


def new_conversation(user_id):
    import uuid
    cid = "CV-" + uuid.uuid4().hex[:16]
    with db.get_conn() as conn:
        conn.execute("INSERT INTO chat_conversations (id, user_id) VALUES (%s, %s)", (cid, user_id))
    return {"id": cid, "user_id": user_id, "memory": {}}


def history(conv_id, limit=12):
    with db.get_conn() as conn:
        rows = conn.execute("SELECT role, text FROM chat_messages WHERE conversation_id=%s ORDER BY id DESC LIMIT %s", (conv_id, limit)).fetchall()
    return [{"who": "me" if r["role"] == "user" else "bot", "text": r["text"]} for r in reversed(rows)]


def append_turn(conv_id, user_text, reply, intent, source, memory):
    with db.get_conn() as conn:
        conn.execute("INSERT INTO chat_messages (conversation_id, role, text) VALUES (%s, 'user', %s)", (conv_id, user_text))
        conn.execute("INSERT INTO chat_messages (conversation_id, role, text, intent, source) VALUES (%s, 'assistant', %s, %s, %s)", (conv_id, reply, intent, source))
        conn.execute("UPDATE chat_conversations SET last_at=now(), message_count=message_count+2, engine=%s, memory=%s::jsonb WHERE id=%s",
                     (source, json.dumps(memory or {}), conv_id))


_CONV_COLS = ("c.id, c.user_id, u.name AS user_name, extract(epoch FROM c.started_at)::float AS started_at, "
              "extract(epoch FROM c.last_at)::float AS last_at, c.message_count, c.engine")


def list_conversations(limit=50, offset=0, user_id=None):
    where, args = (" WHERE c.user_id=%s", [user_id]) if user_id else ("", [])
    with db.get_conn() as conn:
        rows = conn.execute(f"SELECT {_CONV_COLS} FROM chat_conversations c LEFT JOIN users u ON u.id=c.user_id{where} "
                            "ORDER BY c.last_at DESC LIMIT %s OFFSET %s", args + [max(1, min(200, int(limit))), max(0, int(offset))]).fetchall()
        total = conn.execute(f"SELECT count(*) AS n FROM chat_conversations c{where}", args).fetchone()["n"]
    return {"total": total, "conversations": [dict(r) for r in rows]}


def conversation_messages(conv_id):
    with db.get_conn() as conn:
        conv = conn.execute(f"SELECT {_CONV_COLS} FROM chat_conversations c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=%s", (conv_id,)).fetchone()
        if not conv: return None
        rows = conn.execute("SELECT role, text, intent, source, extract(epoch FROM created_at)::float AS created_at FROM chat_messages "
                            "WHERE conversation_id=%s ORDER BY id", (conv_id,)).fetchall()
    return {**dict(conv), "messages": [dict(r) for r in rows]}


def delete_conversation(conv_id):
    with db.get_conn() as conn:
        return conn.execute("DELETE FROM chat_conversations WHERE id=%s", (conv_id,)).rowcount > 0
