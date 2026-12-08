"""Stay&Dine REST API: accounts, shared state, bookings, orders, reservations, reviews, bill. All routes live under /api."""
import os

from flask import Blueprint, jsonify, request

import auth, billing, bookings, db, orders, records, state
from auth import AuthError, current_user, require_login, require_staff
from bookings import BookingError

bp = Blueprint("api", __name__, url_prefix="/api")


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise BookingError("request body must be a JSON object")
    return data


def conn():
    return db.request_conn()


def is_staff(u=None):
    u = u or current_user()
    return bool(u and u.get("role") == "admin")


def ok(**kw):
    kw.setdefault("version", db.version(conn()))
    return jsonify(kw)


@bp.errorhandler(AuthError)
def _auth_err(e):
    return jsonify({"error": str(e)}), e.status


@bp.errorhandler(BookingError)
def _biz_err(e):
    return jsonify({"error": str(e)}), e.status


@bp.errorhandler(state.Forbidden)
def _forbidden(e):
    return jsonify({"error": str(e)}), 403


# ------------------------------------------------------------------ accounts
@bp.post("/auth/register")
def register():
    d = body(); c = conn()
    with c.transaction():
        row = auth.create_user(c, name=d.get("name"), email=d.get("email"), password=d.get("password"), role="guest",
                               extra={"diet": "any", "joined": __import__("datetime").date.today().isoformat()})
    resp = jsonify({"user": auth.public_user(row), "token": auth.issue_token(row)})
    return auth.set_session_cookie(resp, auth.issue_token(row))


@bp.post("/auth/login")
def login():
    d = body(); c = conn()
    try:
        with c.transaction():
            row = auth.login(c, d.get("email"), d.get("password"))
            if row["role"] == "admin":
                auth.audit(c, "Signed in", row.get("staff_role") or "", auth.public_user(row))
    except AuthError as e:
        # the failed-attempt counter must survive the rollback of the transaction above
        if e.status == 401:
            c.execute("INSERT INTO login_attempts (email) VALUES (lower(%s))", (str(d.get("email") or "").strip(),))
        raise
    tok = auth.issue_token(row)
    return auth.set_session_cookie(jsonify({"user": auth.public_user(row), "token": tok}), tok)


@bp.post("/auth/logout")
def logout():
    return auth.clear_session_cookie(jsonify({"ok": True}))


@bp.get("/auth/me")
def me():
    u = current_user()
    return jsonify({"user": u, "sections": sorted(auth.sections_for(u)) if u else []})


@bp.post("/auth/password")
@require_login
def change_password():
    d = body(); c = conn(); u = current_user()
    row = auth.get_user(c, u["id"])
    from werkzeug.security import check_password_hash
    if not check_password_hash(row["password_hash"], str(d.get("current") or "")):
        raise AuthError("Your current password doesn't match.", 400)
    auth.validate_password(d.get("new"))
    with c.transaction():
        row = c.execute("UPDATE users SET password_hash=%s WHERE id=%s RETURNING *", (auth.hash_password(d["new"]), u["id"])).fetchone()
    tok = auth.issue_token(row)
    return auth.set_session_cookie(jsonify({"ok": True, "token": tok}), tok)


# ------------------------------------------------------------------ shared state
@bp.get("/state")
def state_get():
    c = conn(); u = current_user()
    return jsonify({"version": db.version(c), "state": state.snapshot(c, u), "me": u})


@bp.get("/state/version")
def state_version():
    return jsonify({"version": db.version(conn())})


@bp.put("/state")
@require_staff()
def state_put():
    d = body(); ch = d.get("changes")
    if not isinstance(ch, dict):
        raise BookingError("'changes' must be an object of {collection: change}")
    c = conn()
    with c.transaction():
        written = state.apply_changes(c, current_user(), ch)
    return ok(written=written)


# ------------------------------------------------------------------ hotel
@bp.get("/availability")
def availability():
    ci, co = request.args.get("checkIn"), request.args.get("checkOut")
    bookings.parse_stay(ci, co, allow_past=is_staff())
    return jsonify({"checkIn": ci, "checkOut": co, "available": bookings.availability(conn(), ci, co, request.args.get("guests", type=int))})


@bp.post("/bookings")
@require_login
def create_booking():
    c = conn()
    with c.transaction():
        b = bookings.create_booking(c, body(), current_user(), staff=is_staff())
        if is_staff():
            auth.audit(c, "Created booking", f"{b['id']} · {b['guestName']} · Room {b['roomNo']}")
    return ok(booking=b), 201


@bp.post("/bookings/<bid>/cancel")
@require_login
def cancel_booking(bid):
    c = conn(); staff = is_staff() and auth.can(current_user(), "bookings")
    with c.transaction():
        b = bookings.cancel_booking(c, bid, current_user(), staff=staff)
        auth.audit(c, "Cancelled booking", bid)
    return ok(booking=b)


@bp.patch("/bookings/<bid>")
@require_staff("bookings", "housekeeping")
def update_booking(bid):
    c = conn()
    with c.transaction():
        b = bookings.update_booking(c, bid, body(), current_user())
        auth.audit(c, "Updated booking", bid)
    return ok(booking=b)


@bp.post("/bookings/<bid>/check-in")
@require_staff("bookings")
def check_in(bid):
    c = conn()
    with c.transaction():
        b = bookings.check_in(c, bid); auth.audit(c, "Checked in", f"{bid} · Room {b['roomNo']}")
    return ok(booking=b)


@bp.post("/bookings/<bid>/check-out")
@require_staff("bookings")
def check_out(bid):
    c = conn()
    with c.transaction():
        b = bookings.check_out(c, bid); auth.audit(c, "Checked out", f"{bid} · Room {b['roomNo']}")
    return ok(booking=b)


# ------------------------------------------------------------------ restaurant
@bp.post("/orders")
@require_login
def place_order():
    c = conn(); staff = is_staff()
    with c.transaction():
        o = orders.place_order(c, body(), current_user(), staff=staff)
        if staff:
            auth.audit(c, "Created order", f"{o['id']} · {o['guestName']}")
    return ok(order=o), 201


@bp.patch("/orders/<oid>")
@require_staff("orders")
def update_order(oid):
    c = conn()
    with c.transaction():
        o = orders.update_order(c, oid, body()); auth.audit(c, "Updated order", f"{oid} · {o['status']}")
    return ok(order=o)


@bp.post("/reservations")
@require_login
def reserve():
    c = conn(); staff = is_staff()
    with c.transaction():
        r = orders.reserve(c, body(), current_user(), staff=staff)
        if staff:
            auth.audit(c, "Created reservation", f"{r['id']} · {r['guestName']} · {r['date']} {r['time']}")
    return ok(reservation=r), 201


@bp.post("/reservations/<rid>/cancel")
@require_login
def cancel_reservation(rid):
    c = conn(); u = current_user()
    with c.transaction():
        if is_staff() and auth.can(u, "reservations"):
            r = records.get(c, "reservations", rid, lock=True)
            if not r:
                raise BookingError("Reservation not found.", 404)
        else:
            r = orders.my_reservation(c, rid, u)
        r = records.upsert(c, "reservations", {**r, "status": "Cancelled"}); db.bump(c)
    return ok(reservation=r)


@bp.post("/reviews")
@require_login
def add_review():
    c = conn()
    with c.transaction():
        r = orders.add_review(c, body(), current_user())
    return ok(review=r), 201


@bp.put("/favorites")
@require_login
def favorites():
    favs = body().get("favorites")
    if not isinstance(favs, list) or len(favs) > 200 or not all(isinstance(x, str) and len(x) < 60 for x in favs):
        raise BookingError("'favorites' must be a list of dish ids")
    c = conn()
    with c.transaction():
        c.execute("UPDATE users SET favorites=%s WHERE id=%s", (records.Jsonb(list(dict.fromkeys(favs))), current_user()["id"]))
    return ok(favorites=favs)


# ------------------------------------------------------------------ bill
def _bill_owner(d):
    u = current_user()
    target = d.get("userId") or u["id"]
    if target != u["id"] and not (is_staff(u) and auth.can(u, "billing")):
        raise state.Forbidden("You can only see your own bill.")
    return target, target != u["id"] or is_staff(u)


@bp.get("/bill")
@require_login
def get_bill():
    target, _ = _bill_owner({"userId": request.args.get("userId")})
    b = billing.bill(conn(), target)
    return jsonify({k: v for k, v in b.items() if k != "roomNames"})


@bp.post("/bill/pay")
@require_login
def pay_bill():
    d = body(); target, staff = _bill_owner(d)
    if not staff and os.environ.get("ALLOW_ONLINE_PAYMENT", "0") != "1":
        raise BookingError("Online payment isn't available yet. Please settle your bill at the front desk.", 403)
    c = conn()
    with c.transaction():
        r = billing.pay(c, target, d.get("method") or ("Card" if staff else "Card (online)"), current_user(), staff=staff)
        if staff:
            auth.audit(c, "Took payment", f"{target} · {r['total']} · {d.get('method') or 'Card'}")
    return ok(**r)


@bp.post("/bill/promo")
@require_login
def apply_promo():
    d = body(); target, _ = _bill_owner(d)
    c = conn()
    with c.transaction():
        a = billing.apply_promo(c, target, d.get("code"))
    return ok(adjustment=a)
