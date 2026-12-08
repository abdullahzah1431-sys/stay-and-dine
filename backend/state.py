"""The data the browser works from (GET /api/state) and the staff console's transitional write path (PUT /api/state).

Reading: the snapshot is built from the database for the signed-in user. Visitors and guests see the public catalogue and
only their own bookings, orders, reservations and bill; staff see the hotel's operational data. Every collection key is
always present (empty when not visible) so nothing from another browser can linger in a visitor's copy.

Writing: guests never write here; they use the dedicated endpoints. Staff console screens still edit their copy and push
record-level changes ({collection: {upsert: [...], delete: [...]}} or a whole document), each checked against the
sections the person's role allows. These pushes go through the same validation as the dedicated endpoints for bookings
(conflict checks via the database constraint) and never accept password hashes or role escalation from a non-manager.
"""
from datetime import date, timedelta

from psycopg import errors

import auth, db, records
from bookings import BookingError, room_types

VERSION = 3
TABLE_COLLS = list(records.TABLES)
LOCAL_KEYS = {"session", "cart", "chat", "draft", "resDraft", "checkout", "notifSeen", "chatConv"}

# collection -> console sections allowed to write it (any one is enough)
WRITE_SECTIONS = {
    "bookings": {"bookings", "housekeeping", "guests"}, "orders": {"orders"}, "reservations": {"reservations"},
    "reviews": {"reviews"},   # payments and bill adjustments: only via /api/bill/* and /api/admin/* (checked endpoints)
    "catalog": {"rooms", "menu", "settings", "pricing"}, "settings": {"settings", "ai"}, "roles": {"staff"},
    "units": {"housekeeping", "rooms", "bookings"}, "tables": {"reservations", "settings"},
    "inventory": {"inventory", "menu"}, "suppliers": {"inventory"}, "purchaseOrders": {"inventory"}, "stockMoves": {"inventory"},
    "promos": {"promotions"}, "priceOverrides": {"pricing"}, "kb": {"ai"}, "guestMeta": {"guests"},
    "notifications": set(auth.ALL_SECTIONS), "users": {"staff", "guests"}, "audit": set(auth.ALL_SECTIONS),
}


# ------------------------------------------------------------------ derived analytics (until the admin analytics module replaces them)
def history(conn, days=30):
    units = len(db.doc(conn, "units", []) or []) or 1
    start = date.today() - timedelta(days=days - 1)
    rows = conn.execute("""
        SELECT d::date AS day,
               count(b.id) AS occ, coalesce(sum(b.rate), 0) AS room_rev
        FROM generate_series(%s::date, current_date, interval '1 day') d
        LEFT JOIN bookings b ON b.status IN ('Confirmed','Checked in','Checked out') AND b.check_in <= d::date AND b.check_out > d::date
        GROUP BY d ORDER BY d""", (start,)).fetchall()
    rest = {r["day"]: float(r["rev"]) for r in conn.execute(
        "SELECT created::date AS day, sum(total) AS rev FROM orders WHERE status <> 'Cancelled' AND created >= %s GROUP BY 1", (start,)).fetchall()}
    return [{"date": r["day"].isoformat(), "occupancy": round(min(1, r["occ"] / units), 3), "roomRevenue": round(float(r["room_rev"])),
             "restRevenue": round(rest.get(r["day"], 0))} for r in rows]


def sales(conn, days=14):
    start = date.today() - timedelta(days=days)
    out = {}
    menu = [d["id"] for d in ((db.doc(conn, "catalog", {}) or {}).get("dishes") or [])]
    for m in menu:
        out[m] = [0] * days
    rows = conn.execute("""SELECT o.created::date AS day, it->>'id' AS dish, sum((it->>'qty')::int) AS n
                           FROM orders o, jsonb_array_elements(o.items) it
                           WHERE o.status <> 'Cancelled' AND o.created >= %s AND o.created < current_date GROUP BY 1, 2""", (start,)).fetchall()
    for r in rows:
        i = (r["day"] - start).days
        if r["dish"] in out and 0 <= i < days:
            out[r["dish"]][i] = int(r["n"])
    return out


def _users(conn, only_id=None):
    q = "SELECT * FROM users" + (" WHERE id=%s" if only_id else "") + " ORDER BY created_at"
    rows = conn.execute(q, (only_id,) if only_id else ()).fetchall()
    return rows


def _audit(conn, limit=600):
    rows = conn.execute("SELECT * FROM audit ORDER BY at DESC LIMIT %s", (limit,)).fetchall()
    return [{"id": r["id"], "at": r["at"].isoformat().replace("+00:00", "Z"), "by": r["by_name"], "role": r["role"], "action": r["action"], "detail": r["detail"]} for r in rows]


def snapshot(conn, user):
    """Everything the browser may hold for this user."""
    empty = {k: ([] if k not in ("guestMeta", "priceOverrides", "roles") else {}) for k in db.DOC_KEYS}
    s = {"v": VERSION, **empty, "users": [], "favorites": {}, "history": [], "sales": {}, "audit": [],
         **{c: [] for c in TABLE_COLLS}}
    s["catalog"] = db.doc(conn, "catalog", {})
    s["settings"] = db.doc(conn, "settings", {})
    s["priceOverrides"] = db.doc(conn, "priceOverrides", {})
    s["reviews"] = records.list_all(conn, "reviews")
    s["kb"] = [k for k in (db.doc(conn, "kb", []) or []) if k.get("on", True) is not False]
    hist = history(conn)
    if user and user.get("role") == "admin":
        secs = auth.sections_for(user, conn)
        for k in db.DOC_KEYS:
            s[k] = db.doc(conn, k)
        for c in ("bookings", "orders", "reservations"):
            s[c] = records.list_all(conn, c)
        if secs & {"billing", "reports", "dashboard", "guests", "audit"}:
            s["payments"] = records.list_all(conn, "payments")
            s["adjustments"] = records.list_all(conn, "adjustments")
        rows = _users(conn)
        s["users"] = [auth.public_user(r) for r in rows]
        s["favorites"] = {r["id"]: r["favorites"] for r in rows if r["favorites"]}
        s["history"], s["sales"] = hist, sales(conn)
        s["audit"] = _audit(conn) if "audit" in secs or "dashboard" in secs else []
    else:
        # visitors only need today's occupancy for the on-page price model, never revenue
        s["history"] = [{"date": h["date"], "occupancy": h["occupancy"]} for h in hist]
        if user:
            row = auth.get_user(conn, user["id"])
            s["users"] = [auth.public_user(row)]
            s["favorites"] = {row["id"]: row["favorites"]}
            for c in ("bookings", "orders", "reservations", "payments", "adjustments"):
                s[c] = records.list_all(conn, c, user["id"])
    return s


# ------------------------------------------------------------------ staff writes
class Forbidden(Exception):
    pass


def _can_write(user, coll, secs):
    need = WRITE_SECTIONS.get(coll)
    return need is not None and bool(need & secs)


def _apply_user(conn, me, rec, secs):
    """Staff screen edits to accounts. Only managers with the Staff section may create staff or change staff roles."""
    if not isinstance(rec, dict) or not rec.get("id"):
        raise BookingError("user record needs an id")
    row = auth.get_user(conn, rec["id"])
    staff_admin = "staff" in secs
    profile = {k: v for k, v in rec.items() if k not in ("id", "name", "email", "password", "role", "staffRole", "disabled", "password_hash")}
    if row is None:
        if rec.get("role") != "admin" or not staff_admin:
            raise Forbidden("Only managers with Staff access can add accounts here.")
        pw = rec.get("password")
        if not isinstance(pw, str) or len(pw) < 6:
            raise BookingError("A new staff account needs a password of at least 6 characters.")
        r = auth.create_user(conn, uid=rec["id"], name=rec.get("name"), email=rec.get("email"), password=pw, role="admin",
                             staff_role=rec.get("staffRole") or "Front desk", extra=profile)
        if rec.get("disabled"):
            conn.execute("UPDATE users SET disabled=true WHERE id=%s", (r["id"],))
        auth.audit(conn, "Account created", f"{r['name']} · {r['staff_role']}", me)
        return
    if row["role"] == "admin" and not staff_admin:
        raise Forbidden("Only managers with Staff access can edit staff accounts.")
    sets, args = ["data = data || %s"], [records.Jsonb(profile)]
    if rec.get("name"):
        sets.append("name=%s"); args.append(str(rec["name"])[:120])
    if rec.get("email") and rec["email"].lower() != row["email"].lower():
        if conn.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s) AND id<>%s", (rec["email"], row["id"])).fetchone():
            raise BookingError("Someone already uses this email.", 409)
        sets.append("email=%s"); args.append(rec["email"].strip())
    if staff_admin and row["role"] == "admin":
        if rec.get("staffRole") and rec["staffRole"] != row["staff_role"]:
            sets.append("staff_role=%s"); args.append(rec["staffRole"])
        if "disabled" in rec and row["id"] != me["id"]:
            sets.append("disabled=%s"); args.append(bool(rec["disabled"]))
        pw = rec.get("password")
        if isinstance(pw, str) and pw and len(pw) >= 6 and not pw.startswith(("scrypt:", "pbkdf2:")):
            sets.append("password_hash=%s"); args.append(auth.hash_password(pw))
    args.append(row["id"])
    conn.execute(f"UPDATE users SET {', '.join(sets)} WHERE id=%s", args)


def _delete_user(conn, me, uid, secs):
    row = auth.get_user(conn, uid)
    if not row:
        return
    if row["role"] != "admin" or "staff" not in secs:
        raise Forbidden("Only managers with Staff access can remove staff.")
    if row["id"] == me["id"]:
        raise BookingError("You can't remove your own account.")
    if row["staff_role"] == "General manager":
        n = conn.execute("SELECT count(*) AS n FROM users WHERE role='admin' AND staff_role='General manager' AND NOT disabled").fetchone()["n"]
        if n < 2:
            raise BookingError("Keep at least one active general manager.")
    # staff accounts are disabled rather than deleted so the audit trail keeps its names
    conn.execute("UPDATE users SET disabled=true, data = data || '{\"removed\": true}' WHERE id=%s", (uid,))


def _check_booking(conn, rec):
    rooms = room_types(conn, active_only=False)
    if rec.get("roomId") not in rooms:
        raise BookingError("Unknown room type.")
    units = {u["no"]: u for u in db.doc(conn, "units", []) or []}
    if rec.get("status") in ("Confirmed", "Checked in"):
        u = units.get(str(rec.get("roomNo")))
        if not u or u.get("roomId") != rec["roomId"]:
            raise BookingError(f"Room {rec.get('roomNo')} isn't a {rooms[rec['roomId']]['name']}.")


def apply_changes(conn, user, changes):
    """Apply a staff console push. Returns the list of collections written. Raises Forbidden / BookingError."""
    secs = auth.sections_for(user, conn)
    written = []
    for coll, ch in changes.items():
        if coll in LOCAL_KEYS or coll in ("v", "history", "sales", "favorites"):
            continue
        if not _can_write(user, coll, secs):
            raise Forbidden(f"Your role can't change {coll}.")
        if coll in db.DOC_KEYS:
            value = ch.get("value") if isinstance(ch, dict) and "value" in ch and set(ch) <= {"value"} else ch
            if coll == "roles" and not isinstance(value, dict):
                raise BookingError("roles must be an object")
            if coll == "roles" and "staff" not in (value.get(user.get("staffRole") or "General manager") or []):
                raise BookingError("You can't remove Staff access from your own role.")
            db.set_doc(conn, coll, value)
            written.append(coll); continue
        if not isinstance(ch, dict):
            raise BookingError(f"'{coll}' changes must be {{upsert: [...], delete: [...]}}")
        ups, dels = ch.get("upsert") or [], ch.get("delete") or []
        if coll == "users":
            for rec in ups:
                _apply_user(conn, user, rec, secs)
            for rid in dels:
                _delete_user(conn, user, rid, secs)
        elif coll == "audit":
            for rec in ups[:50]:
                if isinstance(rec, dict) and rec.get("action"):
                    auth.audit(conn, rec["action"], rec.get("detail", ""), user)    # who/when always come from the server
        else:
            for rec in ups:
                if not isinstance(rec, dict):
                    raise BookingError("invalid record")
                rec = {k: v for k, v in rec.items() if k != "password"}
                if coll == "bookings":
                    _check_booking(conn, rec)
                try:
                    with conn.transaction():
                        if coll == "orders":
                            import orders
                            _, total = orders.price_items(conn, rec.get("items"), check_available=False)
                            records.upsert(conn, coll, rec, extra={"total": total})
                        else:
                            records.upsert(conn, coll, rec)
                except errors.ExclusionViolation:
                    raise BookingError(f"Room {rec.get('roomNo')} is already booked for some of those nights.", 409)
                except (errors.CheckViolation, errors.NotNullViolation, errors.InvalidDatetimeFormat, errors.InvalidTextRepresentation,
                        errors.DatetimeFieldOverflow, errors.NumericValueOutOfRange) as e:
                    raise BookingError(f"Invalid {coll[:-1]}: {e.diag.message_primary}")
                except records.RecordError as e:
                    raise BookingError(str(e))
            for rid in dels:
                if coll in ("payments", "bookings", "orders"):
                    raise Forbidden("Use the delete action for this record; it can't be removed here.")
                records.delete(conn, coll, str(rid))
        written.append(coll)
    if written:
        db.bump(conn)
    return written
