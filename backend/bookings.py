"""Room bookings: availability, unit assignment and the booking lifecycle.

The same functions serve the guest site, the staff console and the chatbot, so every path follows one set of rules.
Availability is checked here, and the database's exclusion constraint (bookings_no_overlap) is the final guarantee:
even two requests racing for the last room cannot both win.
"""
import re
from datetime import date, timedelta

from psycopg import errors

import db, records
from auth import new_id

LIVE = ("Confirmed", "Checked in")
STATUSES = ("Confirmed", "Checked in", "Checked out", "Cancelled", "No-show")
MAX_NIGHTS, MAX_AHEAD_DAYS = 30, 550
HK_RANK = {"Inspected": 0, "Clean": 1, "Dirty": 2}


class BookingError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message); self.status = status


def _d(v, name):
    try:
        return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])
    except (TypeError, ValueError):
        raise BookingError(f"'{name}' must be a date like 2026-05-01")


def parse_stay(check_in, check_out, allow_past=False):
    ci, co = _d(check_in, "checkIn"), _d(check_out, "checkOut")
    if co <= ci:
        raise BookingError("Check-out must be after check-in.")
    if (co - ci).days > MAX_NIGHTS:
        raise BookingError(f"Stays are limited to {MAX_NIGHTS} nights online. Please contact the front desk for longer stays.")
    if not allow_past and ci < date.today():
        raise BookingError("Check-in can't be in the past.")
    if ci > date.today() + timedelta(days=MAX_AHEAD_DAYS):
        raise BookingError("That date is too far ahead to book.")
    return ci, co


def room_types(conn, active_only=True):
    rooms = (db.doc(conn, "catalog", {}) or {}).get("rooms") or []
    return {r["id"]: r for r in rooms if not active_only or r.get("active", True) is not False}


def price(conn, room):
    """Tonight's rate for a room type: a manager's price override if set, otherwise the base rate."""
    ov = db.doc(conn, "priceOverrides", {}) or {}
    return ov.get(room["id"], room.get("base"))


def _busy_rooms(conn, ci, co, exclude=None):
    rows = conn.execute("SELECT room_no FROM bookings WHERE status = ANY(%s) AND check_in < %s AND check_out > %s AND id <> %s",
                        (list(LIVE), co, ci, exclude or "")).fetchall()
    return {r["room_no"] for r in rows}


def free_units(conn, room_id, check_in, check_out, exclude_booking_id=None):
    """Physical rooms of this type with no live booking overlapping [check_in, check_out), best housekeeping state first."""
    ci, co = _d(check_in, "checkIn"), _d(check_out, "checkOut")
    busy = _busy_rooms(conn, ci, co, exclude_booking_id)
    units = [u for u in (db.doc(conn, "units", []) or []) if u.get("roomId") == room_id and u.get("hk") != "Out of order" and u.get("no") not in busy]
    return sorted(units, key=lambda u: HK_RANK.get(u.get("hk"), 3))


def assign_unit(conn, room_id, check_in, check_out, exclude_booking_id=None):
    u = free_units(conn, room_id, check_in, check_out, exclude_booking_id)
    return u[0]["no"] if u else None


def availability(conn, check_in, check_out, guests=None):
    """{room_type_id: number of free rooms} for active room types that fit the party."""
    ci, co = _d(check_in, "checkIn"), _d(check_out, "checkOut")
    busy = _busy_rooms(conn, ci, co)
    units = db.doc(conn, "units", []) or []
    out = {}
    for rid, r in room_types(conn).items():
        if guests and int(guests) > int(r.get("guests", 0)):
            out[rid] = 0; continue
        out[rid] = sum(1 for u in units if u.get("roomId") == rid and u.get("hk") != "Out of order" and u.get("no") not in busy)
    return out


def _clean_text(v, n=500):
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v or "")).strip()[:n]


def _insert(conn, rec):
    """Insert inside a savepoint; returns None if the room was taken in the meantime."""
    try:
        with conn.transaction():
            return records.upsert(conn, "bookings", rec)
    except errors.ExclusionViolation:
        return None


def create_booking(conn, data, user, staff=False):
    """Create a booking. Guests book for themselves at the current rate; staff may also pick the guest, room, rate and status."""
    if not isinstance(data, dict):
        raise BookingError("booking must be an object")
    settings = db.doc(conn, "settings", {}) or {}
    if not staff and (settings.get("features") or {}).get("onlineBooking") is False:
        raise BookingError("Online booking is paused right now. Please call the front desk.", 403)
    rooms = room_types(conn, active_only=not staff)
    room = rooms.get(data.get("roomId"))
    if not room:
        raise BookingError("That room type isn't available.")
    ci, co = parse_stay(data.get("checkIn"), data.get("checkOut"), allow_past=staff)
    try:
        guests = int(data.get("guests") or 1)
    except (TypeError, ValueError):
        raise BookingError("'guests' must be a number")
    if guests < 1 or guests > int(room.get("guests", 1)):
        raise BookingError(f"{room['name']} sleeps up to {room.get('guests')}. Choose a larger room or fewer guests.")
    guest_name = _clean_text(data.get("guestName") or user["name"], 120)
    if len(guest_name) < 2:
        raise BookingError("Enter the guest name for the booking.")

    rec = {"guestName": guest_name, "roomId": room["id"], "checkIn": ci.isoformat(), "checkOut": co.isoformat(), "guests": guests,
           "requests": _clean_text(data.get("requests")), "created": date.today().isoformat(), "paid": False, "status": "Confirmed"}
    risk = data.get("risk")
    if isinstance(risk, dict):
        rec["risk"] = {"level": str(risk.get("level", ""))[:10], "p": float(risk.get("p") or 0),
                       "reasons": [str(x)[:120] for x in (risk.get("reasons") or [])][:6]}
    if staff:
        rec.update({"userId": _clean_text(data.get("userId"), 40) or new_id("W"), "source": _clean_text(data.get("source") or "Front desk", 40),
                    "deposit": bool(data.get("deposit")), "rate": float(data.get("rate") if data.get("rate") not in (None, "") else price(conn, room))})
        if data.get("status") in STATUSES:
            rec["status"] = data["status"]
        if rec["rate"] < 0:
            raise BookingError("Rate can't be negative.")
    else:
        rec.update({"userId": user["id"], "source": "Website", "deposit": False, "rate": float(price(conn, room))})
        if (settings.get("features") or {}).get("onlineBooking") is False:
            raise BookingError("Online booking is paused right now.", 403)

    if staff and data.get("roomNo"):
        units = {u["no"]: u for u in db.doc(conn, "units", []) or []}
        u = units.get(str(data["roomNo"]))
        if not u or u.get("roomId") != room["id"]:
            raise BookingError(f"Room {data['roomNo']} isn't a {room['name']}.")
        candidates = [u["no"]]
    else:
        candidates = [u["no"] for u in free_units(conn, room["id"], ci, co)]
    for no in candidates:
        rec["id"] = new_id("BK-")
        rec["roomNo"] = no
        b = _insert(conn, rec)
        if b:
            db.bump(conn)
            return b
    if staff and data.get("roomNo"):
        raise BookingError(f"Room {data['roomNo']} is already booked for some of those nights.", 409)
    raise BookingError(f"Sorry, {room['name']} is fully booked for those dates. Try other dates or another room type.", 409)


def _load(conn, booking_id):
    b = records.get(conn, "bookings", booking_id, lock=True)
    if not b:
        raise BookingError("Booking not found.", 404)
    return b


def update_booking(conn, booking_id, changes, user=None):
    """Staff edit: dates, room type/number, guests, rate, status, paid, requests. Conflicts are rejected by the database."""
    b = _load(conn, booking_id)
    allowed = {"guestName", "roomId", "roomNo", "checkIn", "checkOut", "guests", "rate", "status", "paid", "requests", "deposit", "source", "risk", "userId"}
    nb = {**b, **{k: v for k, v in (changes or {}).items() if k in allowed}}
    if nb["status"] not in STATUSES:
        raise BookingError("Unknown booking status.")
    room = room_types(conn, active_only=False).get(nb["roomId"])
    if not room:
        raise BookingError("Unknown room type.")
    ci, co = _d(nb["checkIn"], "checkIn"), _d(nb["checkOut"], "checkOut")
    if co <= ci:
        raise BookingError("Check-out must be after check-in.")
    if nb["roomId"] != b["roomId"] and nb["roomNo"] == b["roomNo"]:
        nb["roomNo"] = assign_unit(conn, nb["roomId"], ci, co, booking_id) or ""
    unit = next((u for u in db.doc(conn, "units", []) or [] if u.get("no") == str(nb["roomNo"])), None)
    if not unit or unit.get("roomId") != nb["roomId"]:
        raise BookingError(f"No free {room['name']} for those dates.", 409)
    try:
        with conn.transaction():
            out = records.upsert(conn, "bookings", nb)
    except errors.ExclusionViolation:
        raise BookingError(f"Room {nb['roomNo']} is already booked for some of those nights.", 409)
    if b["status"] == "Checked in" and out["status"] == "Checked out":
        _set_unit(conn, b["roomNo"], hk="Dirty", assignee="")     # same as the check-out action
    db.bump(conn)
    return out


def cancel_booking(conn, booking_id, user, staff=False):
    b = _load(conn, booking_id)
    if not staff and b["userId"] != user["id"]:
        raise BookingError("Booking not found.", 404)
    if b["status"] == "Cancelled":
        return b
    if not staff and b["status"] != "Confirmed":
        raise BookingError("This booking can no longer be cancelled online. Please speak to the front desk.", 409)
    out = records.upsert(conn, "bookings", {**b, "status": "Cancelled"})
    db.bump(conn)
    return out


def _set_unit(conn, room_no, **fields):
    units = db.doc_for_update(conn, "units", [])
    for u in units:
        if u.get("no") == room_no:
            u.update(fields)
    db.set_doc(conn, "units", units)


def check_in(conn, booking_id):
    b = _load(conn, booking_id)
    if b["status"] != "Confirmed":
        raise BookingError(f"Only confirmed bookings can be checked in (this one is {b['status']}).", 409)
    out = records.upsert(conn, "bookings", {**b, "status": "Checked in", "checkedInAt": _now_iso()})
    db.bump(conn)
    return out


def check_out(conn, booking_id):
    b = _load(conn, booking_id)
    if b["status"] != "Checked in":
        raise BookingError(f"Only checked-in guests can be checked out (this one is {b['status']}).", 409)
    out = records.upsert(conn, "bookings", {**b, "status": "Checked out", "checkedOutAt": _now_iso()})
    _set_unit(conn, b["roomNo"], hk="Dirty", assignee="")     # the room goes to housekeeping
    return out


def _now_iso():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def active_stay(conn, user_id, current_only=False):
    """The guest's next live stay (same rule as Store.activeStay). current_only: only a stay that has already started."""
    rows = conn.execute("SELECT * FROM bookings WHERE user_id=%s AND status = ANY(%s) AND check_out >= current_date"
                        + (" AND check_in <= current_date" if current_only else "") + " ORDER BY check_in LIMIT 1",
                        (user_id, list(LIVE))).fetchall()
    return records.from_row("bookings", rows[0]) if rows else None
