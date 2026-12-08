"""The combined room + restaurant bill, payments and promo codes (same arithmetic as Store.bill in js/store.js)."""
from datetime import date, datetime, timezone

import db, records
from auth import new_id
from bookings import BookingError, room_types


class BillingError(BookingError):
    pass


def _nights(b):
    return max(1, (date.fromisoformat(b["checkOut"]) - date.fromisoformat(b["checkIn"])).days)


def bill(conn, user_id):
    hotel = ((db.doc(conn, "catalog", {}) or {}).get("hotel")) or {}
    rooms_by_id = room_types(conn, active_only=False)
    menu = {d["id"]: d for d in ((db.doc(conn, "catalog", {}) or {}).get("dishes") or [])}
    stays = [b for b in records.list_all(conn, "bookings", user_id) if b["status"] != "Cancelled" and not b["paid"]]
    orders = [o for o in records.list_all(conn, "orders", user_id) if not o["paid"] and o["status"] != "Cancelled"]
    adjs = [a for a in records.list_all(conn, "adjustments", user_id) if not a["paid"]]
    rooms = round(sum(_nights(b) * float(b["rate"]) for b in stays), 2)
    food = round(sum(float(menu.get(i["id"], {}).get("price", 0)) * i["qty"] for o in orders for i in o["items"]), 2)
    adjust = round(sum(float(a["amount"]) for a in adjs), 2)
    service = round(food * float(hotel.get("serviceRate", 0)), 2)
    tax = round(max(0, rooms + food + adjust + service) * float(hotel.get("taxRate", 0)), 2)
    total = round(max(0, rooms + food + adjust + service + tax), 2)
    return {"rooms": rooms, "food": food, "adjust": adjust, "service": service, "tax": tax, "total": total,
            "stays": stays, "orders": orders, "adjustments": adjs, "roomNames": {k: v.get("name") for k, v in rooms_by_id.items()}}


def pay(conn, user_id, method, by_user, staff=False):
    method = method if method in ("Card", "Cash", "Bank transfer", "City ledger", "Card (online)") else "Card"
    # lock this guest's open charges so two payments can't race
    conn.execute("SELECT id FROM bookings WHERE user_id=%s FOR UPDATE", (user_id,))
    conn.execute("SELECT id FROM orders WHERE user_id=%s FOR UPDATE", (user_id,))
    b = bill(conn, user_id)
    pm = None
    if b["total"] > 0:
        refs = [x["id"] for x in b["stays"] + b["orders"]][:3]
        guest = (b["stays"][0]["guestName"] if b["stays"] else b["orders"][0]["guestName"] if b["orders"] else None)
        if not guest:
            r = conn.execute("SELECT name FROM users WHERE id=%s", (user_id,)).fetchone()
            guest = r["name"] if r else "Guest"
        pm = records.upsert(conn, "payments", {"id": new_id("PM-"), "userId": user_id, "guestName": guest, "amount": b["total"], "method": method,
                                               "type": "Payment", "date": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                                               "by": by_user["name"] if staff else "Guest (online)", "ref": ", ".join(refs)})
    conn.execute("UPDATE bookings SET paid=true, updated_at=now() WHERE user_id=%s AND status <> 'Cancelled'", (user_id,))
    conn.execute("UPDATE orders SET paid=true, updated_at=now() WHERE user_id=%s", (user_id,))
    conn.execute("UPDATE adjustments SET paid=true WHERE user_id=%s", (user_id,))
    db.bump(conn)
    return {"payment": pm, "total": b["total"]}


def promo_check(conn, code):
    code = str(code or "").strip().upper()
    p = next((x for x in (db.doc(conn, "promos", []) or []) if x.get("code", "").upper() == code), None)
    if not p:
        raise BillingError("That code isn't valid.")
    if not p.get("active"):
        raise BillingError("That code is no longer active.")
    if p.get("expires") and p["expires"] < date.today().isoformat():
        raise BillingError("That code has expired.")
    if p.get("max") and p.get("uses", 0) >= p["max"]:
        raise BillingError("That code has reached its usage limit.")
    return p


def apply_promo(conn, user_id, code):
    promos = db.doc_for_update(conn, "promos", [])
    p = promo_check(conn, code)
    if conn.execute("SELECT 1 FROM adjustments WHERE user_id=%s AND NOT paid AND data ? 'promo'", (user_id,)).fetchone():
        raise BillingError("A promo code is already applied to this bill.")
    b = bill(conn, user_id)
    base = b["rooms"] if p["applies"] == "rooms" else b["food"] if p["applies"] == "food" else b["rooms"] + b["food"]
    if base <= 0:
        what = "room and restaurant" if p["applies"] == "all" else "room" if p["applies"] == "rooms" else "restaurant"
        raise BillingError(f"This code applies to {what} charges, and there are none on the bill.")
    amt = -min(base, round(base * float(p["value"]) / 100, 2) if p["type"] == "percent" else float(p["value"]))
    a = records.upsert(conn, "adjustments", {"id": new_id("AD-"), "userId": user_id, "label": f"Promo {p['code']}", "detail": p.get("desc", ""),
                                             "amount": amt, "date": date.today().isoformat(), "promo": p["code"], "paid": False})
    for x in promos:
        if x.get("code") == p["code"]:
            x["uses"] = int(x.get("uses", 0)) + 1
    db.set_doc(conn, "promos", promos)
    return a
