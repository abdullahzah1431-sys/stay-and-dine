"""Stay&Dine staff console API (/api/admin/*).

The operations where money, rooms or access are at stake get their own checked endpoints here (the "hybrid" design):
deleting bookings, guest accounts, staff accounts, password resets, folio charges/discounts and refunds. Booking
create/edit/cancel/check-in/check-out, order and reservation creation, payments and promo codes use the endpoints in
api.py, which the console now calls directly. Low-risk configuration (menu, room types, settings, promos, inventory,
housekeeping status, knowledge base) still saves through PUT /api/state, checked per role in state.py.

Every write here runs in one transaction, is checked against the caller's role on the server and is written to the
audit log by the server (who and when never come from the browser).
"""
import secrets
from datetime import date, datetime, timezone

from flask import Blueprint, jsonify, request

import auth, billing, db, records, state
from auth import AuthError, current_user, require_staff
from bookings import BookingError

bp = Blueprint("admin_api", __name__, url_prefix="/api/admin")

PAYMENT_METHODS = ("Card", "Cash", "Bank transfer", "City ledger")


@bp.errorhandler(AuthError)
def _auth_err(e):
    return jsonify({"error": str(e)}), e.status


@bp.errorhandler(BookingError)
def _biz_err(e):
    return jsonify({"error": str(e)}), e.status


@bp.errorhandler(state.Forbidden)
def _forbidden(e):
    return jsonify({"error": str(e)}), 403


def body():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise BookingError("request body must be a JSON object")
    return d


def conn():
    return db.request_conn()


def ok(**kw):
    kw.setdefault("version", db.version(conn()))
    return jsonify(kw)


def _now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _temp_password(prefix="Temp"):
    return prefix + secrets.token_hex(3)          # 6 hex chars: meets the 6+ rule and is easy to read out


def _text(v, n=120):
    return str(v or "").strip()[:n]


# ------------------------------------------------------------------ bookings
@bp.delete("/bookings/<bid>")
@require_staff("bookings")
def delete_booking(bid):
    """Remove a booking made in error. Stays that happened or were paid are kept (cancel them instead) so reports and
    folios never lose money that changed hands."""
    c = conn()
    with c.transaction():
        b = records.get(c, "bookings", bid, lock=True)
        if not b:
            raise BookingError("Booking not found.", 404)
        if b["status"] in ("Checked in", "Checked out"):
            raise BookingError("Guests have stayed on this booking, so it can't be deleted. Cancel or edit it instead.", 409)
        if b.get("paid"):
            raise BookingError("This booking has been paid, so it can't be deleted. Refund it in Billing and cancel it instead.", 409)
        records.delete(c, "bookings", bid)
        auth.audit(c, "Deleted booking", f"{bid} · {b['guestName']}")
        db.bump(c)
    return ok(deleted=bid)


# ------------------------------------------------------------------ guest accounts
@bp.post("/guests")
@require_staff("guests")
def add_guest():
    d = body(); c = conn()
    pw = d.get("password") or _temp_password("Welcome")
    with c.transaction():
        row = auth.create_user(c, name=d.get("name"), email=d.get("email"), password=pw, role="guest",
                               extra={"diet": "any", "joined": date.today().isoformat(), "phone": _text(d.get("phone"), 40)})
        meta = db.doc_for_update(c, "guestMeta", {}) or {}
        meta[row["id"]] = {"phone": _text(d.get("phone"), 40), "vip": bool(d.get("vip")), "tags": []}
        db.set_doc(c, "guestMeta", meta)
        auth.audit(c, "Added guest", f"{row['name']} · {row['email']}")
        db.bump(c)
    # the temporary password is shown once to the staff member who created it, never stored in clear
    return ok(user=auth.public_user(row), password=pw), 201


def _target(c, uid):
    row = auth.get_user(c, uid)
    if not row:
        raise BookingError("Account not found.", 404)
    me, secs = current_user(), auth.sections_for(current_user(), c)
    need = "staff" if row["role"] == "admin" else "guests"
    if need not in secs:
        raise state.Forbidden("Only managers with Staff access can change staff accounts." if need == "staff" else "Your role can't change guest accounts.")
    return row, me


@bp.post("/users/<uid>/reset-password")
@require_staff("guests", "staff")
def reset_password(uid):
    c = conn()
    with c.transaction():
        row, me = _target(c, uid)
        pw = _temp_password()
        c.execute("UPDATE users SET password_hash=%s WHERE id=%s", (auth.hash_password(pw), uid))   # also ends their sessions
        auth.audit(c, "Reset staff password" if row["role"] == "admin" else "Reset guest password", row["name"])
    return ok(password=pw)


@bp.post("/users/<uid>/disabled")
@require_staff("guests", "staff")
def set_disabled(uid):
    d = body(); c = conn(); off = bool(d.get("disabled"))
    with c.transaction():
        row, me = _target(c, uid)
        if row["id"] == me["id"]:
            raise BookingError("You can't disable your own account.")
        if off and row["role"] == "admin":
            _keep_a_manager(c, row)
        c.execute("UPDATE users SET disabled=%s WHERE id=%s", (off, uid))
        who = "staff" if row["role"] == "admin" else "guest"
        auth.audit(c, f"{'Disabled' if off else 'Enabled'} {who} account", row["name"])
        db.bump(c)
    return ok(disabled=off)


# ------------------------------------------------------------------ staff accounts
STAFF_PROFILE = ("title", "shift", "phone")


def _roles(c):
    return db.doc(c, "roles", {}) or {}


def _keep_a_manager(c, row):
    if (row.get("staff_role") or "General manager") != "General manager":
        return
    n = c.execute("SELECT count(*) AS n FROM users WHERE role='admin' AND staff_role='General manager' AND NOT disabled AND id<>%s",
                  (row["id"],)).fetchone()["n"]
    if n < 1:
        raise BookingError("Keep at least one active general manager.")


@bp.post("/staff")
@require_staff("staff")
def add_staff():
    d = body(); c = conn()
    role = d.get("staffRole") or "Front desk"
    if role not in _roles(c):
        raise BookingError("Unknown staff role.")
    pw = d.get("password") or _temp_password("Staff")
    with c.transaction():
        row = auth.create_user(c, name=d.get("name"), email=d.get("email"), password=pw, role="admin", staff_role=role,
                               extra={**{k: _text(d.get(k), 60) for k in STAFF_PROFILE}, "joined": date.today().isoformat()})
        if d.get("active") is False:
            c.execute("UPDATE users SET disabled=true WHERE id=%s", (row["id"],))
        auth.audit(c, "Added staff", f"{row['name']} · {role}")
        db.bump(c)
        row = auth.get_user(c, row["id"])
    return ok(user=auth.public_user(row), password=pw), 201


@bp.patch("/staff/<uid>")
@require_staff("staff")
def update_staff(uid):
    d = body(); c = conn()
    with c.transaction():
        row = auth.get_user(c, uid)
        if not row or row["role"] != "admin":
            raise BookingError("Staff member not found.", 404)
        me = current_user()
        sets, args, notes = [], [], []
        if d.get("name"):
            name = _text(d["name"])
            if len(name) < 2:
                raise BookingError("Enter the full name.")
            sets.append("name=%s"); args.append(name)
        if d.get("email") and d["email"].strip().lower() != row["email"].lower():
            import re
            if not re.match(auth.EMAIL_RE, d["email"].strip()):
                raise BookingError("Enter a valid email address.")
            if c.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s) AND id<>%s", (d["email"].strip(), uid)).fetchone():
                raise BookingError("Someone already uses this email.", 409)
            sets.append("email=%s"); args.append(d["email"].strip())
        role = d.get("staffRole")
        if role and role != row["staff_role"]:
            if role not in _roles(c):
                raise BookingError("Unknown staff role.")
            if row["id"] == me["id"] and "staff" not in (_roles(c).get(role) or []):
                raise BookingError("You can't remove Staff access from your own account.")
            if role != "General manager":
                _keep_a_manager(c, row)
            sets.append("staff_role=%s"); args.append(role); notes.append(f"{row['staff_role']} → {role}")
        if "active" in d:
            off = not d["active"]
            if off != row["disabled"]:
                if row["id"] == me["id"]:
                    raise BookingError("You can't disable your own account.")
                if off:
                    _keep_a_manager(c, row)
                sets.append("disabled=%s"); args.append(off); notes.append("disabled" if off else "enabled")
        if d.get("password"):
            auth.validate_password(d["password"])
            sets.append("password_hash=%s"); args.append(auth.hash_password(d["password"])); notes.append("password changed")
        prof = {k: _text(d[k], 60) for k in STAFF_PROFILE if k in d}
        if prof:
            sets.append("data = data || %s"); args.append(records.Jsonb(prof))
        if sets:
            c.execute(f"UPDATE users SET {', '.join(sets)} WHERE id=%s", [*args, uid])
            auth.audit(c, "Updated staff", " · ".join([row["name"], *notes]))
            db.bump(c)
        row = auth.get_user(c, uid)
    return ok(user=auth.public_user(row))


@bp.delete("/staff/<uid>")
@require_staff("staff")
def remove_staff(uid):
    c = conn()
    with c.transaction():
        row = auth.get_user(c, uid)
        if not row or row["role"] != "admin":
            raise BookingError("Staff member not found.", 404)
        state._delete_user(c, current_user(), uid, auth.sections_for(current_user(), c))   # disables, keeps the audit trail
        auth.audit(c, "Removed staff", row["name"])
        db.bump(c)
    return ok(removed=uid)


# ------------------------------------------------------------------ billing
def _guest_exists(c, uid):
    if c.execute("SELECT 1 FROM users WHERE id=%s UNION SELECT 1 FROM bookings WHERE user_id=%s UNION SELECT 1 FROM orders WHERE user_id=%s",
                 (uid, uid, uid)).fetchone() is None:
        raise BookingError("Guest not found.", 404)


@bp.post("/folios/<uid>/adjustments")
@require_staff("billing")
def add_adjustment(uid):
    d = body(); c = conn()
    label = _text(d.get("label"), 120)
    try:
        amount = round(float(d.get("amount")), 2)
    except (TypeError, ValueError):
        raise BookingError("Enter an amount.")
    if not label or not amount:
        raise BookingError("Add a description and an amount.")
    if abs(amount) > 100000:
        raise BookingError("That amount is too large.")
    with c.transaction():
        _guest_exists(c, uid)
        me = current_user()
        a = records.upsert(c, "adjustments", {"id": auth.new_id("AD-"), "userId": uid, "label": label, "detail": "Discount" if amount < 0 else "Charge",
                                               "amount": amount, "date": date.today().isoformat(), "paid": False, "by": me["name"]})
        auth.audit(c, "Added discount" if amount < 0 else "Added charge", f"{uid} · {label} {amount:.2f}")
        db.bump(c)
    return ok(adjustment=a), 201


@bp.delete("/adjustments/<aid>")
@require_staff("billing")
def remove_adjustment(aid):
    c = conn()
    with c.transaction():
        a = records.get(c, "adjustments", aid, lock=True)
        if not a:
            raise BookingError("Folio line not found.", 404)
        if a.get("paid"):
            raise BookingError("This line has already been paid. Issue a refund instead.", 409)
        if a.get("promo"):
            promos = db.doc_for_update(c, "promos", []) or []
            for p in promos:
                if p.get("code") == a["promo"]:
                    p["uses"] = max(0, int(p.get("uses", 0)) - 1)
            db.set_doc(c, "promos", promos)
        records.delete(c, "adjustments", aid)
        auth.audit(c, "Removed folio line", f"{a['userId']} · {a.get('label', '')}")
        db.bump(c)
    return ok(deleted=aid)


@bp.post("/payments/<pid>/refund")
@require_staff("billing")
def refund(pid):
    d = body(); c = conn()
    try:
        amount = round(float(d.get("amount")), 2)
    except (TypeError, ValueError):
        raise BookingError("Enter the refund amount.")
    if amount <= 0:
        raise BookingError("The refund must be more than zero.")
    with c.transaction():
        p = records.get(c, "payments", pid, lock=True)
        if not p or p.get("type", "Payment") != "Payment":
            raise BookingError("Payment not found.", 404)
        done = -float(c.execute("SELECT coalesce(sum(amount), 0) AS s FROM payments WHERE data->>'of' = %s", (pid,)).fetchone()["s"])
        left = round(float(p["amount"]) - done, 2)
        if amount > left + 1e-9:
            raise BookingError(f"You can refund at most {left:.2f}.", 409)
        reason = _text(d.get("reason"), 60) or "Other"
        note = _text(d.get("note"), 200)
        rf = records.upsert(c, "payments", {"id": auth.new_id("RF-"), "of": pid, "userId": p["userId"], "guestName": p.get("guestName", ""),
                                             "amount": -amount, "method": p.get("method", ""), "type": "Refund", "date": _now(),
                                             "by": current_user()["name"], "ref": reason + (" · " + note if note else "")})
        auth.audit(c, "Issued refund", f"{p.get('guestName', '')} · {amount:.2f} · {reason}")
        db.bump(c)
    return ok(refund=rf), 201
