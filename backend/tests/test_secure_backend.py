"""Tests for the Postgres backend: auth, RBAC, bookings with conflict checks, orders, reservations, bill, staff writes.

Needs a throwaway Postgres database: TEST_DATABASE_URL (or DATABASE_URL). Every table is dropped and recreated first.
"""
import os, threading
from datetime import date, timedelta

import pytest

URL = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_DATABASE_URL to a throwaway Postgres database")
if URL:
    os.environ["DATABASE_URL"] = URL
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ["COOKIE_SECURE"] = "0"
os.environ.pop("ANTHROPIC_API_KEY", None)

D = lambda n: (date.today() + timedelta(days=n)).isoformat()
GM = ("gm@test.local", "manager-pass-1")


@pytest.fixture(scope="module")
def app():
    import psycopg, db
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    db.init(demo=False, admin_email=GM[0], admin_password=GM[1], admin_name="Test Manager")
    import app as A
    return A.app


def client(app, creds=None):
    c = app.test_client()
    if creds:
        r = c.post("/api/auth/login", json={"email": creds[0], "password": creds[1]})
        assert r.status_code == 200, r.json
    return c


@pytest.fixture(scope="module")
def guest(app):
    c = app.test_client()
    r = c.post("/api/auth/register", json={"name": "Gina Guest", "email": "gina@test.local", "password": "guestpass"})
    assert r.status_code == 200, r.json
    return c


@pytest.fixture(scope="module")
def gm(app):
    return client(app, GM)


# ------------------------------------------------------------------ auth
def test_passwords_are_hashed_and_never_returned(app, guest, gm):
    import db
    with db.get_conn() as conn:
        h = conn.execute("SELECT password_hash FROM users WHERE email='gina@test.local'").fetchone()["password_hash"]
    assert h.startswith("scrypt:") and "guestpass" not in h
    s = gm.get("/api/state").json["state"]
    assert s["users"] and all("password" not in u and "password_hash" not in u for u in s["users"])


def test_register_rules(app):
    c = app.test_client()
    assert c.post("/api/auth/register", json={"name": "X Y", "email": "gina@TEST.local", "password": "abcdef"}).status_code == 409
    assert c.post("/api/auth/register", json={"name": "X Y", "email": "bad", "password": "abcdef"}).status_code == 400
    assert c.post("/api/auth/register", json={"name": "X Y", "email": "x@y.zz", "password": "123"}).status_code == 400
    # nobody can self-register as staff
    r = c.post("/api/auth/register", json={"name": "Evil One", "email": "evil@y.zz", "password": "abcdef", "role": "admin"})
    assert r.json["user"]["role"] == "guest"


def test_login_errors_and_session_cookie(app):
    c = app.test_client()
    assert c.post("/api/auth/login", json={"email": "gina@test.local", "password": "wrong"}).status_code == 401
    assert c.get("/api/auth/me").json["user"] is None
    r = c.post("/api/auth/login", json={"email": "GINA@test.local", "password": "guestpass"})
    assert r.status_code == 200 and "HttpOnly" in r.headers["Set-Cookie"]
    assert c.get("/api/auth/me").json["user"]["email"] == "gina@test.local"
    c.post("/api/auth/logout")
    assert c.get("/api/auth/me").json["user"] is None


def test_bearer_token_and_tampering(app):
    c = app.test_client()
    tok = c.post("/api/auth/login", json={"email": "gina@test.local", "password": "guestpass"}).json["token"]
    fresh = app.test_client()
    assert fresh.get("/api/auth/me", headers={"Authorization": "Bearer " + tok}).json["user"]["name"] == "Gina Guest"
    assert fresh.get("/api/auth/me", headers={"Authorization": "Bearer " + tok[:-2] + "xx"}).json["user"] is None


def test_lockout_after_repeated_failures(app):
    c = app.test_client()
    c.post("/api/auth/register", json={"name": "Lock Me", "email": "lock@test.local", "password": "rightpass"})
    codes = [c.post("/api/auth/login", json={"email": "lock@test.local", "password": "nope"}).status_code for _ in range(9)]
    assert codes[-1] == 429
    assert c.post("/api/auth/login", json={"email": "lock@test.local", "password": "rightpass"}).status_code == 429


# ------------------------------------------------------------------ state visibility + RBAC
def test_anonymous_cannot_write_state_or_see_private_data(app, gm):
    c = app.test_client()
    assert c.put("/api/state", json={"changes": {"users": {"upsert": [{"id": "X", "role": "admin"}]}}}).status_code == 401
    s = c.get("/api/state").json["state"]
    assert s["users"] == [] and s["bookings"] == [] and s["payments"] == [] and s["catalog"]["rooms"]
    assert all(set(h) == {"date", "occupancy"} for h in s["history"])


def test_guest_cannot_write_state(guest):
    assert guest.put("/api/state", json={"changes": {"settings": {}}}).status_code == 403


def test_staff_role_limits(app, gm):
    r = gm.put("/api/state", json={"changes": {"users": {"upsert": [{"id": "S-HK", "name": "Hana Keeper", "email": "hk@test.local", "password": "hkpass1",
                                                                        "role": "admin", "staffRole": "Housekeeping"}]}}})
    assert r.status_code == 200, r.json
    hk = client(app, ("hk@test.local", "hkpass1"))
    assert hk.put("/api/state", json={"changes": {"promos": []}}).status_code == 403
    assert hk.put("/api/state", json={"changes": {"users": {"upsert": [{"id": "S-HK", "staffRole": "General manager"}]}}}).status_code == 403
    units = gm.get("/api/state").json["state"]["units"]
    units[0]["hk"] = "Dirty"
    assert hk.put("/api/state", json={"changes": {"units": units}}).status_code == 200
    assert hk.get("/api/state").json["state"]["payments"] == []


# ------------------------------------------------------------------ bookings
def test_guest_booking_is_priced_and_owned_by_server(guest):
    r = guest.post("/api/bookings", json={"roomId": "deluxe-king", "checkIn": D(10), "checkOut": D(12), "guests": 2, "guestName": "Gina Guest",
                                          "rate": 1, "userId": "someone-else", "status": "Checked out", "roomNo": "999"})
    assert r.status_code == 201, r.json
    b = r.json["booking"]
    assert b["rate"] == 189 and b["status"] == "Confirmed" and b["userId"] != "someone-else" and b["roomNo"].startswith("4")
    mine = guest.get("/api/state").json["state"]["bookings"]
    assert [x["id"] for x in mine] == [b["id"]]


def test_booking_validation(guest):
    bad = [{"roomId": "nope", "checkIn": D(5), "checkOut": D(6)},
           {"roomId": "deluxe-king", "checkIn": D(6), "checkOut": D(5)},
           {"roomId": "deluxe-king", "checkIn": D(-3), "checkOut": D(-1)},
           {"roomId": "deluxe-king", "checkIn": D(5), "checkOut": D(6), "guests": 9},
           {"roomId": "deluxe-king", "checkIn": D(5), "checkOut": D(60)}]
    for b in bad:
        assert guest.post("/api/bookings", json={**b, "guestName": "G G"}).status_code == 400, b
    assert guest.application.test_client().post("/api/bookings", json={}).status_code == 401


def test_no_overbooking_and_availability(app, guest):
    # signature-suite has 6 rooms: the 7th booking for the same nights must fail
    avail = guest.get(f"/api/availability?checkIn={D(40)}&checkOut={D(43)}").json["available"]
    assert avail["signature-suite"] == 6
    codes = [guest.post("/api/bookings", json={"roomId": "signature-suite", "checkIn": D(40), "checkOut": D(43), "guests": 2, "guestName": "Gina Guest"}).status_code for _ in range(7)]
    assert codes == [201] * 6 + [409]
    assert guest.get(f"/api/availability?checkIn={D(41)}&checkOut={D(42)}").json["available"]["signature-suite"] == 0
    # adjacent stay (check-in on the others' check-out day) is fine
    assert guest.post("/api/bookings", json={"roomId": "signature-suite", "checkIn": D(43), "checkOut": D(44), "guests": 1, "guestName": "Gina Guest"}).status_code == 201


def test_concurrent_bookings_cannot_share_a_room(app):
    users = []
    for i in range(10):
        c = app.test_client()
        c.post("/api/auth/register", json={"name": f"Racer {i}", "email": f"race{i}@test.local", "password": "racepass"})
        users.append(c)
    # exec-suite has 12 rooms; book all 12 first from one client, minus 2
    results = []
    def go(c):
        results.append(c.post("/api/bookings", json={"roomId": "exec-suite", "checkIn": D(70), "checkOut": D(72), "guests": 1, "guestName": "Racer"}).status_code)
    ts = [threading.Thread(target=go, args=(c,)) for c in users]
    [t.start() for t in ts]; [t.join() for t in ts]
    import db
    with db.get_conn() as conn:
        rows = conn.execute("SELECT room_no, count(*) n FROM bookings WHERE room_id='exec-suite' AND check_in=%s AND status='Confirmed' GROUP BY 1", (D(70),)).fetchall()
    assert all(r["n"] == 1 for r in rows) and results.count(201) == len(rows) == 10


def test_db_constraint_blocks_staff_double_booking(gm):
    r1 = gm.post("/api/bookings", json={"roomId": "heritage", "roomNo": "501", "checkIn": D(80), "checkOut": D(83), "guestName": "Walk In", "guests": 1})
    assert r1.status_code == 201, r1.json
    r2 = gm.post("/api/bookings", json={"roomId": "heritage", "roomNo": "501", "checkIn": D(82), "checkOut": D(84), "guestName": "Walk In 2", "guests": 1})
    assert r2.status_code == 409
    # the console's bulk path is guarded by the same constraint
    b = dict(r1.json["booking"]); b.update(id="BK-COPY", checkIn=D(81), checkOut=D(82))
    assert gm.put("/api/state", json={"changes": {"bookings": {"upsert": [b]}}}).status_code == 409


def test_cancel_rules(app, guest, gm):
    b = guest.post("/api/bookings", json={"roomId": "twin-garden", "checkIn": D(20), "checkOut": D(21), "guests": 1, "guestName": "Gina Guest"}).json["booking"]
    other = app.test_client(); other.post("/api/auth/register", json={"name": "Other Person", "email": "other@test.local", "password": "otherpass"})
    assert other.post(f"/api/bookings/{b['id']}/cancel").status_code == 404
    assert gm.post(f"/api/bookings/{b['id']}/check-in").status_code == 200
    assert guest.post(f"/api/bookings/{b['id']}/cancel").status_code == 409     # already checked in
    assert gm.post(f"/api/bookings/{b['id']}/check-out").status_code == 200
    b2 = guest.post("/api/bookings", json={"roomId": "twin-garden", "checkIn": D(25), "checkOut": D(26), "guests": 1, "guestName": "Gina Guest"}).json["booking"]
    assert guest.post(f"/api/bookings/{b2['id']}/cancel").json["booking"]["status"] == "Cancelled"


# ------------------------------------------------------------------ orders, reservations, reviews, bill
def test_order_is_priced_on_server_and_draws_stock(guest, gm):
    inv0 = {i["id"]: i["stock"] for i in gm.get("/api/state").json["state"]["inventory"]}
    r = guest.post("/api/orders", json={"items": [{"id": "steak", "qty": 2}, {"id": "latte", "qty": 1}], "mode": "Takeaway", "total": 0.01})
    assert r.status_code == 201, r.json
    o = r.json["order"]
    menu = {d["id"]: d["price"] for d in gm.get("/api/state").json["state"]["catalog"]["dishes"]}
    assert o["total"] == menu["steak"] * 2 + menu["latte"] and o["status"] == "Received"
    inv1 = {i["id"]: i["stock"] for i in gm.get("/api/state").json["state"]["inventory"]}
    assert inv1["ribeye"] == max(0, inv0["ribeye"] - 2)
    assert guest.post("/api/orders", json={"items": [{"id": "ghost", "qty": 1}], "mode": "Takeaway"}).status_code == 400
    assert guest.post("/api/orders", json={"items": [{"id": "steak", "qty": 0}], "mode": "Takeaway"}).status_code == 400
    assert guest.post("/api/orders", json={"items": [], "mode": "Takeaway"}).status_code == 400
    assert guest.post("/api/orders", json={"items": [{"id": "steak", "qty": 1}], "mode": "Room Service"}).status_code == 400  # no stay, no room no


def test_reservation_rules(guest, gm):
    ok = guest.post("/api/reservations", json={"date": D(3), "time": "19:00", "people": 2, "notes": "Window"})
    assert ok.status_code == 201, ok.json
    assert guest.post("/api/reservations", json={"date": D(3), "time": "03:00", "people": 2}).status_code == 400
    assert guest.post("/api/reservations", json={"date": D(-1), "time": "19:00", "people": 2}).status_code == 400
    assert guest.post("/api/reservations", json={"date": D(3), "time": "19:00", "people": 40}).status_code == 400
    a = gm.post("/api/reservations", json={"date": D(4), "time": "19:00", "people": 2, "guestName": "Walk In", "table": "T1"})
    assert a.status_code == 201
    assert gm.post("/api/reservations", json={"date": D(4), "time": "20:00", "people": 2, "guestName": "Clash", "table": "T1"}).status_code == 409
    rid = ok.json["reservation"]["id"]
    assert guest.post(f"/api/reservations/{rid}/cancel").json["reservation"]["status"] == "Cancelled"


def test_review_and_bill_flow(guest, gm):
    r = guest.post("/api/reviews", json={"stars": 5, "text": "Lovely stay, friendly staff and delicious food", "about": "Hotel", "name": "Spoofed"})
    assert r.status_code == 201 and r.json["review"]["name"] == "Gina Guest" and r.json["review"]["sentiment"]["label"] == "Positive"
    assert guest.post("/api/reviews", json={"stars": 9, "text": "hmm ok"}).status_code == 400
    b = guest.get("/api/bill").json
    assert b["total"] > 0 and b["tax"] > 0
    assert guest.post("/api/bill/promo", json={"code": "nope"}).status_code == 400
    a = guest.post("/api/bill/promo", json={"code": "WELCOME10"})
    assert a.status_code == 200 and a.json["adjustment"]["amount"] < 0
    assert guest.post("/api/bill/promo", json={"code": "DINE15"}).status_code == 400          # one promo per bill
    me = guest.get("/api/auth/me").json["user"]["id"]
    assert guest.get("/api/bill?userId=U1").status_code == 403                                # not someone else's bill
    # no payment gateway: guests are sent to the front desk, staff take the payment
    p = guest.post("/api/bill/pay", json={})
    assert p.status_code == 403 and "front desk" in p.json["error"]
    p = gm.post("/api/bill/pay", json={"userId": me, "method": "Cash"})
    assert p.status_code == 200 and p.json["payment"]["amount"] > 0 and p.json["payment"]["by"] == "Test Manager"
    assert guest.get("/api/bill").json["total"] == 0
    assert any(x["userId"] == me for x in gm.get("/api/state").json["state"]["payments"])


def test_favorites(guest):
    assert guest.put("/api/favorites", json={"favorites": ["steak", "latte"]}).status_code == 200
    s = guest.get("/api/state").json["state"]
    assert list(s["favorites"].values()) == [["steak", "latte"]]


def test_audit_is_written_by_server(gm):
    gm.put("/api/state", json={"changes": {"audit": {"upsert": [{"action": "Tested", "detail": "x", "by": "Somebody Else"}]}}})
    a = gm.get("/api/state").json["state"]["audit"]
    t = next(x for x in a if x["action"] == "Tested")
    assert t["by"] == "Test Manager"


def test_disabled_user_loses_session(app, gm):
    c = app.test_client()
    c.post("/api/auth/register", json={"name": "Temp Staff", "email": "temp@test.local", "password": "temppass"})
    import db
    with db.get_conn() as conn:
        conn.execute("UPDATE users SET role='admin', staff_role='Front desk' WHERE email='temp@test.local'")
        uid = conn.execute("SELECT id FROM users WHERE email='temp@test.local'").fetchone()["id"]
    assert c.get("/api/auth/me").json["user"]["role"] == "admin"
    assert gm.put("/api/state", json={"changes": {"users": {"upsert": [{"id": uid, "disabled": True}]}}}).status_code == 200
    assert c.get("/api/auth/me").json["user"] is None
