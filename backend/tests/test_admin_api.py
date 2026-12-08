"""Staff console endpoints (/api/admin/*) and the console's use of the booking/order/bill endpoints.

Needs a throwaway Postgres database: TEST_DATABASE_URL. Every table is dropped and recreated first.
"""
import os
from datetime import date, timedelta

import pytest

URL = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_DATABASE_URL to a throwaway Postgres database")
if URL:
    os.environ["DATABASE_URL"] = URL
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ["COOKIE_SECURE"] = "0"

D = lambda n: (date.today() + timedelta(days=n)).isoformat()
GM = ("gm-admin@test.local", "manager-pass-1")


@pytest.fixture(scope="module")
def app():
    import psycopg, db
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    db.init(demo=False, admin_email=GM[0], admin_password=GM[1], admin_name="Gail Manager")
    import app as A
    return A.app


def login(app, email, pw):
    c = app.test_client()
    r = c.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.json
    return c


@pytest.fixture(scope="module")
def gm(app):
    return login(app, *GM)


@pytest.fixture(scope="module")
def staff(app, gm):
    """One account per restricted role, created through the console endpoint."""
    out = {}
    for role, email in [("Front desk", "fd@test.local"), ("Kitchen", "kitchen@test.local"), ("Finance", "fin@test.local"), ("Housekeeping", "hk@test.local")]:
        r = gm.post("/api/admin/staff", json={"name": role + " Person", "email": email, "staffRole": role, "password": "staffpass1"})
        assert r.status_code == 201, r.json
        out[role] = login(app, email, "staffpass1")
    return out


def st(c):
    return c.get("/api/state").json["state"]


def audit_actions(c):
    return [a["action"] for a in st(c)["audit"]]


# ------------------------------------------------------------------ access control
def test_admin_routes_need_login_and_role(app, staff):
    anon = app.test_client()
    assert anon.post("/api/admin/staff", json={}).status_code == 401
    g = app.test_client()
    g.post("/api/auth/register", json={"name": "Greg Guest", "email": "greg@test.local", "password": "guestpass"})
    assert g.post("/api/admin/staff", json={"name": "X Y", "email": "x@y.zz"}).status_code == 403
    assert g.delete("/api/admin/bookings/BK-1").status_code == 403
    # a kitchen account can't touch bookings, billing or staff
    k = staff["Kitchen"]
    assert k.delete("/api/admin/bookings/BK-1").status_code == 403
    assert k.post("/api/admin/folios/U1/adjustments", json={"label": "x", "amount": 5}).status_code == 403
    assert k.patch("/api/admin/staff/x", json={}).status_code == 403
    # front desk can't create staff
    assert staff["Front desk"].post("/api/admin/staff", json={"name": "Sneaky", "email": "s@test.local", "staffRole": "General manager"}).status_code == 403


# ------------------------------------------------------------------ front desk: bookings
def test_front_desk_booking_lifecycle(app, staff, gm):
    fd = staff["Front desk"]
    r = fd.post("/api/bookings", json={"guestName": "Walk In", "roomId": "deluxe-king", "checkIn": D(0), "checkOut": D(2), "guests": 2,
                                        "rate": 199, "source": "Walk-in"})
    assert r.status_code == 201, r.json
    b = r.json["booking"]
    assert b["roomNo"] and b["rate"] == 199 and b["userId"].startswith("W")
    # same room, same nights: refused
    clash = fd.post("/api/bookings", json={"guestName": "Clash", "roomId": "deluxe-king", "roomNo": b["roomNo"], "checkIn": D(1), "checkOut": D(3), "guests": 1})
    assert clash.status_code == 409
    # edit then check in / out
    assert fd.patch(f"/api/bookings/{b['id']}", json={"requests": "High floor"}).json["booking"]["requests"] == "High floor"
    r = fd.post(f"/api/bookings/{b['id']}/check-in")
    assert r.status_code == 200 and r.json["booking"]["status"] == "Checked in" and r.json["booking"]["checkedInAt"]
    # stayed bookings can't be deleted
    assert fd.delete(f"/api/admin/bookings/{b['id']}").status_code == 409
    r = fd.post(f"/api/bookings/{b['id']}/check-out")
    assert r.status_code == 200 and r.json["booking"]["status"] == "Checked out"
    unit = next(u for u in st(fd)["units"] if u["no"] == b["roomNo"])
    assert unit["hk"] == "Dirty" and unit["assignee"] == ""
    acts = audit_actions(gm)
    assert {"Created booking", "Checked in", "Checked out", "Updated booking"} <= set(acts)


def test_delete_unstayed_booking(app, staff):
    fd = staff["Front desk"]
    b = fd.post("/api/bookings", json={"guestName": "Mistake", "roomId": "twin-garden", "checkIn": D(10), "checkOut": D(11), "guests": 1}).json["booking"]
    assert fd.delete(f"/api/admin/bookings/{b['id']}").status_code == 200
    assert not any(x["id"] == b["id"] for x in st(fd)["bookings"])
    assert fd.delete(f"/api/admin/bookings/{b['id']}").status_code == 404


def test_state_cannot_delete_bookings_or_write_money(app, staff, gm):
    fd = staff["Front desk"]
    b = fd.post("/api/bookings", json={"guestName": "Keep Me", "roomId": "twin-garden", "checkIn": D(12), "checkOut": D(13), "guests": 1}).json["booking"]
    assert fd.put("/api/state", json={"changes": {"bookings": {"delete": [b["id"]]}}}).status_code == 403
    pm = {"id": "PM-FAKE", "userId": "U1", "amount": 9999, "type": "Payment"}
    assert gm.put("/api/state", json={"changes": {"payments": {"upsert": [pm]}}}).status_code == 403
    assert gm.put("/api/state", json={"changes": {"adjustments": {"upsert": [{"id": "AD-X", "userId": "U1", "amount": -500}]}}}).status_code == 403


def test_checkout_via_edit_sends_room_to_housekeeping(app, staff):
    fd = staff["Front desk"]
    b = fd.post("/api/bookings", json={"guestName": "Edit Out", "roomId": "heritage", "checkIn": D(0), "checkOut": D(1), "guests": 1}).json["booking"]
    fd.post(f"/api/bookings/{b['id']}/check-in")
    assert fd.patch(f"/api/bookings/{b['id']}", json={"status": "Checked out"}).status_code == 200
    assert next(u for u in st(fd)["units"] if u["no"] == b["roomNo"])["hk"] == "Dirty"


# ------------------------------------------------------------------ kitchen: orders
def test_kitchen_order_flow(app, staff):
    k = staff["Kitchen"]
    # kitchen role has no "orders" section by default? it does: orders, inventory, forecasts, menu
    dish = st(k)["catalog"]["dishes"][0]["id"]
    fd = staff["Front desk"]
    assert fd.post("/api/orders", json={"items": [{"id": dish, "qty": 1}], "mode": "Takeaway"}).status_code == 201   # any staff can ring up
    o = k.post("/api/orders", json={"items": [{"id": dish, "qty": 2}], "mode": "Dine-in", "table": "T4", "guestName": "Table Four"}).json["order"]
    assert o["total"] > 0
    r = k.patch(f"/api/orders/{o['id']}", json={"status": "Preparing"})
    assert r.status_code == 200 and r.json["order"]["preparingAt"]
    assert k.patch(f"/api/orders/{o['id']}", json={"status": "Nonsense"}).status_code == 400
    assert staff["Housekeeping"].patch(f"/api/orders/{o['id']}", json={"status": "Ready"}).status_code == 403


# ------------------------------------------------------------------ guests
def test_guest_accounts(app, gm, staff):
    fd = staff["Front desk"]
    r = fd.post("/api/admin/guests", json={"name": "Phone Guest", "email": "phone@test.local", "phone": "+1 555", "vip": True})
    assert r.status_code == 201, r.json
    uid, pw = r.json["user"]["id"], r.json["password"]
    assert st(fd)["guestMeta"][uid]["vip"] is True
    assert fd.post("/api/admin/guests", json={"name": "Dup", "email": "PHONE@test.local"}).status_code == 409
    g = login(app, "phone@test.local", pw)
    # reset ends the old password and session
    new = fd.post(f"/api/admin/users/{uid}/reset-password", json={}).json["password"]
    assert new != pw and g.get("/api/auth/me").json["user"] is None
    login(app, "phone@test.local", new)
    # disable blocks login
    assert fd.post(f"/api/admin/users/{uid}/disabled", json={"disabled": True}).status_code == 200
    assert app.test_client().post("/api/auth/login", json={"email": "phone@test.local", "password": new}).status_code in (401, 403)
    fd.post(f"/api/admin/users/{uid}/disabled", json={"disabled": False})
    # front desk can't reset a staff password
    gm_id = gm.get("/api/auth/me").json["user"]["id"]
    assert fd.post(f"/api/admin/users/{gm_id}/reset-password", json={}).status_code == 403


# ------------------------------------------------------------------ staff
def test_staff_management(app, gm, staff):
    r = gm.post("/api/admin/staff", json={"name": "New Chef", "email": "chef2@test.local", "staffRole": "Kitchen", "title": "Sous Chef"})
    assert r.status_code == 201 and r.json["password"]
    sid = r.json["user"]["id"]
    assert gm.post("/api/admin/staff", json={"name": "Bad Role", "email": "br@test.local", "staffRole": "Overlord"}).status_code == 400
    r = gm.patch(f"/api/admin/staff/{sid}", json={"staffRole": "Restaurant manager", "shift": "Evening", "password": "newpass99"})
    assert r.json["user"]["staffRole"] == "Restaurant manager" and r.json["user"]["shift"] == "Evening"
    login(app, "chef2@test.local", "newpass99")
    assert gm.delete(f"/api/admin/staff/{sid}").status_code == 200
    u = next(x for x in st(gm)["users"] if x["id"] == sid)
    assert u["disabled"] and u["removed"]
    # the last general manager can't be demoted, disabled or removed
    me = gm.get("/api/auth/me").json["user"]["id"]
    assert gm.patch(f"/api/admin/staff/{me}", json={"active": False}).status_code == 400
    assert gm.delete(f"/api/admin/staff/{me}").status_code == 400
    assert {"Added staff", "Updated staff", "Removed staff"} <= set(audit_actions(gm))


# ------------------------------------------------------------------ billing
def test_folio_charges_payment_and_refund(app, staff, gm):
    fin, fd = staff["Finance"], staff["Front desk"]
    b = fd.post("/api/bookings", json={"guestName": "Bill Payer", "roomId": "deluxe-king", "checkIn": D(0), "checkOut": D(2), "guests": 1, "rate": 100}).json["booking"]
    uid = b["userId"]
    a = fin.post(f"/api/admin/folios/{uid}/adjustments", json={"label": "Minibar", "amount": 18})
    assert a.status_code == 201
    d = fin.post(f"/api/admin/folios/{uid}/adjustments", json={"label": "Goodwill", "amount": -10}).json["adjustment"]
    assert fin.post(f"/api/admin/folios/NOPE/adjustments", json={"label": "x", "amount": 1}).status_code == 404
    assert fin.delete(f"/api/admin/adjustments/{d['id']}").status_code == 200
    bill = fin.get(f"/api/bill?userId={uid}").json
    assert bill["rooms"] == 200 and bill["adjust"] == 18
    r = fin.post("/api/bill/pay", json={"userId": uid, "method": "City ledger"})
    assert r.status_code == 200
    pm = r.json["payment"]
    assert pm["method"] == "City ledger" and pm["amount"] == bill["total"]
    # paid lines can't be removed; refunds are capped at what was paid
    assert fin.delete(f"/api/admin/adjustments/{a.json['adjustment']['id']}").status_code == 409
    assert fin.post(f"/api/admin/payments/{pm['id']}/refund", json={"amount": pm["amount"] + 1}).status_code == 409
    r1 = fin.post(f"/api/admin/payments/{pm['id']}/refund", json={"amount": 20, "reason": "Overcharge"})
    assert r1.status_code == 201 and r1.json["refund"]["amount"] == -20
    left = round(pm["amount"] - 20, 2)
    assert fin.post(f"/api/admin/payments/{pm['id']}/refund", json={"amount": left + 0.01}).status_code == 409
    assert fin.post(f"/api/admin/payments/{pm['id']}/refund", json={"amount": left}).status_code == 201
    assert fin.post(f"/api/admin/payments/{r1.json['refund']['id']}/refund", json={"amount": 1}).status_code == 404   # can't refund a refund
    assert staff["Housekeeping"].post(f"/api/admin/payments/{pm["id"]}/refund", json={"amount": 1}).status_code == 403
