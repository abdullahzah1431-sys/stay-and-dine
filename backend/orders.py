"""Restaurant: food orders (server-priced, with inventory draw-down), table reservations and reviews."""
import re
from datetime import date, datetime, timedelta, timezone

import db, records
from auth import new_id
from bookings import active_stay, BookingError as _BE

MODES = ("Dine-in", "Room Service", "Takeaway")
ORDER_STATUSES = ("Received", "Preparing", "Ready", "Delivered", "Cancelled")
RES_STATUSES = ("Confirmed", "Seated", "Completed", "No-show", "Cancelled")


class OrderError(_BE):
    pass


def _txt(v, n=500):
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v or "")).strip()[:n]


def _features(conn):
    return (db.doc(conn, "settings", {}) or {}).get("features") or {}


def dishes(conn):
    return {d["id"]: d for d in ((db.doc(conn, "catalog", {}) or {}).get("dishes") or [])}


def price_items(conn, items, check_available=True):
    """Validate order lines against the live menu and price them on the server. Returns (clean_items, total)."""
    if not isinstance(items, list) or not items:
        raise OrderError("Your order is empty.")
    if len(items) > 40:
        raise OrderError("That order has too many lines.")
    menu, merged = dishes(conn), {}
    for it in items:
        if not isinstance(it, dict):
            raise OrderError("Invalid order line.")
        d = menu.get(it.get("id"))
        if not d:
            raise OrderError("An item in your cart is no longer on the menu.")
        if check_available and (d.get("active") is False or d.get("soldOut")):
            raise OrderError(f"{d['name']} is sold out right now. Remove it to continue.", 409)
        try:
            q = int(it.get("qty"))
        except (TypeError, ValueError):
            raise OrderError("Quantities must be whole numbers.")
        if q < 1 or q > 50:
            raise OrderError("Quantities must be between 1 and 50.")
        merged[d["id"]] = merged.get(d["id"], 0) + q
    clean = [{"id": k, "qty": q} for k, q in merged.items()]
    total = round(sum(float(menu[x["id"]]["price"]) * x["qty"] for x in clean), 2)
    return clean, total


def _draw_down(conn, items):
    inv = db.doc_for_update(conn, "inventory", [])
    for it in items:
        for i in inv:
            if it["id"] in (i.get("dishes") or []):
                i["stock"] = max(0, round(float(i.get("stock", 0)) - it["qty"] * float(i.get("use", 1)), 2))
    db.set_doc(conn, "inventory", inv)


def place_order(conn, data, user, staff=False):
    if not isinstance(data, dict):
        raise OrderError("order must be an object")
    mode = data.get("mode")
    if mode not in MODES:
        raise OrderError("Choose dine-in, room service or takeaway.")
    f = _features(conn)
    if not staff and ((mode == "Room Service" and f.get("roomService") is False) or (mode == "Takeaway" and f.get("takeaway") is False)):
        raise OrderError(f"{mode} is paused right now.", 403)
    items, total = price_items(conn, data.get("items"))
    rec = {"id": new_id("OR-"), "items": items, "mode": mode, "status": "Received", "paid": False,
           "created": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"), "notes": _txt(data.get("notes"))}
    if staff:
        stay_owner = _txt(data.get("userId"), 40) or new_id("W")
        rec.update({"userId": stay_owner, "guestName": _txt(data.get("guestName"), 120) or "Walk-in guest",
                    "roomNo": _txt(data.get("roomNo"), 10), "table": _txt(data.get("table"), 10),
                    "chargeToRoom": bool(data.get("chargeToRoom")), "source": "Staff"})
    else:
        stay = active_stay(conn, user["id"], current_only=True)
        room_no = stay["roomNo"] if stay else re.sub(r"\D", "", str(data.get("roomNo") or ""))[:6]
        if mode == "Room Service" and not room_no:
            raise OrderError("Enter your room number for room service.")
        rec.update({"userId": user["id"], "guestName": user["name"], "roomNo": room_no if mode == "Room Service" else "",
                    "table": _txt(data.get("table"), 10) if mode == "Dine-in" else "",
                    "chargeToRoom": bool(mode != "Takeaway" and stay and data.get("chargeToRoom"))})
    out = records.upsert(conn, "orders", rec, extra={"total": total})
    _draw_down(conn, items)
    return out


def update_order(conn, order_id, changes):
    o = records.get(conn, "orders", order_id, lock=True)
    if not o:
        raise OrderError("Order not found.", 404)
    if "status" in changes and changes["status"] not in ORDER_STATUSES:
        raise OrderError("Unknown order status.")
    allowed = {"status", "paid", "notes", "roomNo", "table", "chargeToRoom"}
    nxt = {**o, **{k: v for k, v in changes.items() if k in allowed}}
    if nxt["status"] != o["status"]:   # kitchen timings for the console (receivedAt, preparingAt, readyAt, deliveredAt)
        nxt[nxt["status"].lower() + "At"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    out = records.upsert(conn, "orders", nxt)
    db.bump(conn)
    return out


# ------------------------------------------------------------------ reservations
def slots(settings):
    """Bookable times from the lunch and dinner windows (same rule as Config.slots in js/config.js)."""
    r = settings.get("restaurant") or {}
    step = max(15, int(r.get("slotMinutes") or 30)); out = []
    def to_min(t):
        h, _, m = t.strip().partition(":"); return int(h) * 60 + int(m or 0)
    for w in (r.get("lunch"), r.get("dinner")):
        parts = re.split(r"[–-]", str(w or ""))
        if len(parts) != 2:
            continue
        try:
            a, b = to_min(parts[0]), to_min(parts[1])
        except ValueError:
            continue
        t = a
        while t <= b - 60:
            out.append(f"{t // 60:02d}:{t % 60:02d}"); t += step
    return out or ["19:00", "19:30", "20:00"]


def _to_min(t):
    return int(t[:2]) * 60 + int(t[3:5])


def reserve(conn, data, user, staff=False):
    if not isinstance(data, dict):
        raise OrderError("reservation must be an object")
    settings = db.doc(conn, "settings", {}) or {}
    if not staff and (settings.get("features") or {}).get("reservations") is False:
        raise OrderError("Table reservations are paused right now.", 403)
    try:
        d = date.fromisoformat(str(data.get("date"))[:10])
    except ValueError:
        raise OrderError("Choose a date.")
    t = str(data.get("time") or "")
    if not re.match(r"^[0-2]\d:[0-5]\d$", t):
        raise OrderError("Choose a time.")
    if not staff:
        if t not in slots(settings):
            raise OrderError("That time isn't available. Pick one of the listed times.")
        now = datetime.now()
        if d < now.date() or (d == now.date() and _to_min(t) < now.hour * 60 + now.minute):
            raise OrderError("That time has passed today. Pick a later time or another day.")
        if d > now.date() + timedelta(days=180):
            raise OrderError("Reservations open up to 6 months ahead.")
    try:
        people = int(data.get("people"))
    except (TypeError, ValueError):
        raise OrderError("Choose the number of people.")
    max_party = int((settings.get("restaurant") or {}).get("maxParty") or 12)
    if people < 1 or people > (50 if staff else max_party):
        raise OrderError(f"Parties of up to {max_party} can book online. Call us for larger groups.")
    rec = {"id": new_id("RS-"), "date": d.isoformat(), "time": t, "people": people, "notes": _txt(data.get("notes")), "status": "Confirmed",
           "table": "", "phone": _txt(data.get("phone"), 40)}
    if staff:
        rec.update({"userId": _txt(data.get("userId"), 40) or new_id("W"), "guestName": _txt(data.get("guestName"), 120) or "Guest",
                    "table": _txt(data.get("table"), 10)})
        if data.get("status") in RES_STATUSES:
            rec["status"] = data["status"]
        if rec["table"]:
            check_table(conn, rec)
    else:
        rec.update({"userId": user["id"], "guestName": user["name"]})
    out = records.upsert(conn, "reservations", rec)
    db.bump(conn)
    return out


def check_table(conn, rec):
    """A table can't hold two live reservations within 90 minutes of each other (the console's rule)."""
    rows = conn.execute("SELECT * FROM reservations WHERE date=%s AND id<>%s AND data->>'table'=%s AND status NOT IN ('Cancelled','No-show','Completed') FOR UPDATE",
                        (rec["date"], rec["id"], rec["table"])).fetchall()
    for r in rows:
        if abs(_to_min(r["time"]) - _to_min(rec["time"])) < 90:
            raise OrderError(f"{rec['table']} is already booked within 90 minutes of {rec['time']}.", 409)


def my_reservation(conn, rid, user):
    r = records.get(conn, "reservations", rid, lock=True)
    if not r or r["userId"] != user["id"]:
        raise OrderError("Reservation not found.", 404)
    return r


# ------------------------------------------------------------------ reviews
def add_review(conn, data, user):
    if (_features(conn)).get("reviews") is False:
        raise OrderError("Reviews are paused right now.", 403)
    try:
        stars = int(data.get("stars"))
    except (TypeError, ValueError):
        stars = 0
    if not 1 <= stars <= 5:
        raise OrderError("Choose a star rating.")
    text = _txt(data.get("text"), 2000)
    if len(text) < 3:
        raise OrderError("Write a few words about your visit.")
    about = data.get("about") if data.get("about") in ("Hotel", "Restaurant") else "Hotel"
    try:
        import services
        sentiment = services.sentiment(text)
    except Exception:
        s = data.get("sentiment") if isinstance(data.get("sentiment"), dict) else {}
        sentiment = {k: s[k] for k in ("label", "confidence", "score") if k in s} or None
    rec = {"id": new_id("RV-"), "userId": user["id"], "name": user["name"], "stars": stars, "text": text, "about": about,
           "date": date.today().isoformat(), "sentiment": sentiment}
    out = records.upsert(conn, "reviews", rec)
    db.bump(conn)
    return out
