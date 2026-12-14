"""Chatbot: date-aware availability, server-side identity and conversation memory, admin review, and the LLM tool loops
(Claude and Gemini, mocked). Needs a throwaway Postgres database: TEST_DATABASE_URL (the schema is wiped)."""
import json, os
from datetime import date, timedelta
from types import SimpleNamespace as NS

import pytest

URL = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_DATABASE_URL to a throwaway Postgres database")
if URL:
    os.environ["DATABASE_URL"] = URL
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ["COOKIE_SECURE"] = "0"
os.environ.pop("ANTHROPIC_API_KEY", None); os.environ.pop("GEMINI_API_KEY", None)

TODAY = date.today()
D = lambda n: (TODAY + timedelta(days=n)).isoformat()
GM = ("gm-chat@test.local", "manager-pass-1")


@pytest.fixture(scope="module")
def app():
    import psycopg, db
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    db._ready = False
    db.init(demo=False, admin_email=GM[0], admin_password=GM[1], admin_name="Chat Manager")
    import app as A
    A.services.ensure_models()
    return A.app


@pytest.fixture(scope="module")
def c(app):
    return app.test_client()


def login(app, email, pw):
    cl = app.test_client()
    assert cl.post("/api/auth/login", json={"email": email, "password": pw}).status_code == 200
    return cl


@pytest.fixture(autouse=True)
def fresh_state(app):
    import db, records, auth
    units = [{"no": f"60{i}", "roomId": "signature-suite", "hk": "Clean"} for i in range(1, 3)] + \
            [{"no": f"40{i}", "roomId": "deluxe-king", "hk": "Clean"} for i in range(1, 4)] + [{"no": "404", "roomId": "deluxe-king", "hk": "Out of order"}] + \
            [{"no": f"50{i}", "roomId": "ocean-king", "hk": "Clean"} for i in range(1, 3)]
    with db.get_conn() as conn:
        conn.execute("DELETE FROM chat_conversations; DELETE FROM bookings; DELETE FROM orders; DELETE FROM adjustments;")
        conn.execute("DELETE FROM users WHERE id IN ('U1','U2')")
        auth.create_user(conn, uid="U1", name="Sara Ahmed", email="sara@test.local", password="guestpass1")
        auth.create_user(conn, uid="U2", name="Omar Khan", email="omar@test.local", password="guestpass2")
        db.set_doc(conn, "units", units); db.set_doc(conn, "priceOverrides", {"deluxe-king": 199}); db.set_doc(conn, "kb", [])
        for b in [{"id": "B1", "userId": "U1", "guestName": "Sara Ahmed", "roomId": "signature-suite", "roomNo": "601", "checkIn": D(5), "checkOut": D(8), "guests": 2, "status": "Confirmed", "rate": 600, "paid": False},
                  {"id": "B2", "userId": "U2", "guestName": "Omar Khan", "roomId": "signature-suite", "roomNo": "602", "checkIn": D(6), "checkOut": D(7), "guests": 2, "status": "Confirmed", "rate": 600, "paid": False},
                  {"id": "B3", "userId": "U2", "guestName": "Omar Khan", "roomId": "deluxe-king", "roomNo": "401", "checkIn": D(5), "checkOut": D(6), "guests": 2, "status": "Cancelled", "rate": 189, "paid": False}]:
            records.upsert(conn, "bookings", b)
        db.bump(conn)
    yield


import chat, chat_data, chat_dates


# ---------------------------------------------------------------- dates
def test_parse_stay_variants():
    p = chat_dates.parse_stay(f"room for 2 guests from {D(3)} to {D(6)}")
    assert p == {"check_in": D(3), "check_out": D(6), "guests": 2}
    p = chat_dates.parse_stay("tomorrow for 3 nights, 4 people")
    assert p["check_in"] == D(1) and p["check_out"] == D(4) and p["guests"] == 4
    d = TODAY + timedelta(days=40)
    p = chat_dates.parse_stay(d.strftime("%B %d") + " for two nights")
    assert p["check_in"] == d.isoformat() and p["nights"] == 2
    assert chat_dates.parse_stay("this weekend")["nights"] == 2


def test_memory_carries_dates_across_turns():
    m = chat_dates.merge_memory({}, f"a room on {D(10)} for 2 nights")
    m = chat_dates.merge_memory(m, "what about 3 nights?")
    assert m["check_in"] == D(10) and m["check_out"] == D(13)
    m = chat_dates.merge_memory(m, "for 4 people")
    assert m["guests"] == 4 and m["check_in"] == D(10)


# ---------------------------------------------------------------- availability
def test_availability_respects_overlaps_out_of_order_and_cancellations():
    av = {r["id"]: r for r in chat_data.availability(D(5), D(8), 2)["rooms"]}
    assert av["signature-suite"]["rooms_left"] == 0 and not av["signature-suite"]["available"]   # both suites booked on night 6
    assert av["deluxe-king"]["rooms_left"] == 3                                                  # 404 out of order, B3 cancelled
    assert av["deluxe-king"]["price_per_night"] == 199 and av["deluxe-king"]["stay_total"] == 597  # staff price override
    av = {r["id"]: r for r in chat_data.availability(D(7), D(9), 2)["rooms"]}
    assert av["signature-suite"]["rooms_left"] == 1                                              # 602 frees up; check-out day is bookable
    assert av["heritage"]["rooms_left"] == 0                                                     # no physical rooms of that type
    assert "exec-suite" in av and "twin-garden" in av


def test_availability_rejects_bad_dates():
    for a, b in [(D(-1), D(2)), (D(3), D(3)), (D(3), D(40)), ("soon", D(2))]:
        with pytest.raises(chat_data.DateError): chat_data.availability(a, b, 2)


# ---------------------------------------------------------------- offline engine, end to end through POST /chat
def test_offline_dated_search_only_offers_free_rooms(c):
    r = c.post("/chat", json={"message": f"Is a suite available from {D(5)} to {D(8)} for 2 guests?"}).json
    assert r["source"] == "offline-ml" and r["conversation_id"].startswith("CV-")
    ids = [x["id"] for x in r["cards"]]
    assert "signature-suite" not in ids and ids
    assert r["action"] == {"type": "suggest_rooms", "guests": 2, "nights": 3, "check_in": D(5), "check_out": D(8)}


def test_offline_follow_up_uses_conversation_memory(c):
    r1 = c.post("/chat", json={"message": f"any rooms free on {D(20)} for 2 nights?"}).json
    r2 = c.post("/chat", json={"message": "what about 4 nights instead?", "conversation_id": r1["conversation_id"]}).json
    assert r2["conversation_id"] == r1["conversation_id"]
    assert r2["action"]["check_in"] == D(20) and r2["action"]["nights"] == 4


def test_offline_asks_for_dates_when_missing(c):
    r = c.post("/chat", json={"message": "book a room for 3 guests"}).json
    assert r["cards"] and "dates" in r["reply"].lower() and "check_in" not in r["action"]


def test_existing_offline_flows_still_work(c):
    r = c.post("/chat", json={"message": "order 2 lava cakes"}).json
    assert r["action"]["items"] == [{"id": "lava-cake", "qty": 2}]
    assert c.post("/chat", json={}).status_code == 400


# ---------------------------------------------------------------- identity
def test_guest_id_in_body_is_ignored(c):
    r = c.post("/chat", json={"message": "check my bill", "guest_id": "U1"}).json
    assert r["action"]["type"] == "login" and "$" not in r["reply"]


def test_verified_user_gets_own_bill_and_bookings(app):
    sara = login(app, "sara@test.local", "guestpass1")
    r = sara.post("/chat", json={"message": "check my bill", "guest_id": "U2"}).json
    assert r["action"]["type"] == "open_bill" and "$1,980.00" in r["reply"]           # 3 nights x 600 + 10% tax
    r = sara.post("/chat", json={"message": "show my bookings"}).json
    assert D(5) in r["reply"] and "602" not in r["reply"]


def test_conversation_cannot_be_hijacked():
    mine = chat.handle({"message": f"rooms on {D(30)} for 2 nights"}, {"id": "U1", "name": "Sara Ahmed"})["conversation_id"]
    other = chat.handle({"message": "hello", "conversation_id": mine}, {"id": "U2", "name": "Omar Khan"})["conversation_id"]
    anon = chat.handle({"message": "hello", "conversation_id": mine}, None)["conversation_id"]
    assert other != mine and anon != mine


# ---------------------------------------------------------------- admin review
def test_conversations_are_stored_and_staff_only(c):
    cid = c.post("/chat", json={"message": "hotel timings"}).json["conversation_id"]
    stored = chat_data.conversation_messages(cid)
    assert [m["role"] for m in stored["messages"]] == ["user", "assistant"] and stored["messages"][1]["source"] == "offline-ml"
    r = c.get("/api/admin/chat/conversations"); assert r.status_code == 401 and r.is_json
    assert c.get(f"/api/admin/chat/conversations/{cid}").json["error"]
    assert c.delete(f"/api/admin/chat/conversations/{cid}").status_code == 401


def test_admin_endpoints_with_staff_session(app, c):
    gm = login(app, *GM)
    cid = c.post("/chat", json={"message": "hello"}).json["conversation_id"]
    lst = gm.get("/api/admin/chat/conversations?limit=5").json
    assert lst["total"] >= 1 and lst["conversations"][0]["id"] == cid and isinstance(lst["conversations"][0]["last_at"], float)
    assert gm.get(f"/api/admin/chat/conversations/{cid}").json["messages"][0]["text"] == "hello"
    assert gm.delete(f"/api/admin/chat/conversations/{cid}").json == {"ok": True}
    assert gm.get(f"/api/admin/chat/conversations/{cid}").status_code == 404
    guest = login(app, "sara@test.local", "guestpass1")
    r = guest.get("/api/admin/chat/conversations")
    assert r.status_code == 403 and r.is_json


# ---------------------------------------------------------------- Claude path (mocked client: no key needed)
class FakeClient:
    def __init__(self, script): self.script, self.calls = list(script), []; self.messages = self
    def create(self, **kw):
        self.calls.append(json.loads(json.dumps(kw, default=lambda o: o.__dict__)))
        return self.script.pop(0)


def tool(name, inp, i="t1"): return NS(type="tool_use", name=name, input=inp, id=i)


def run_llm(monkeypatch, script, body, user=None):
    fake = FakeClient(script)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test"); monkeypatch.delenv("GEMINI_API_KEY", raising=False); monkeypatch.setattr(chat, "_client", fake)
    return chat.handle(body, user), fake


def test_llm_tool_loop_grounds_answer_in_availability(monkeypatch):
    script = [NS(stop_reason="tool_use", content=[tool("check_availability", {"check_in": D(5), "check_out": D(8), "guests": 2})]),
              NS(stop_reason="tool_use", content=[tool("respond", {"reply": "The Deluxe King is free.", "intent": "book_room", "room_ids": ["signature-suite", "deluxe-king"]}, "t2")])]
    r, fake = run_llm(monkeypatch, script, {"message": f"room {D(5)} to {D(8)} for 2?"})
    assert r["source"] == "claude" and r["reply"] == "The Deluxe King is free."
    tr = fake.calls[1]["messages"][-1]["content"][0]
    rooms = {x["id"]: x for x in json.loads(tr["content"])["rooms"]}
    assert rooms["signature-suite"]["available"] is False and rooms["deluxe-king"]["rooms_left"] == 3
    assert [x["id"] for x in r["cards"]] == ["deluxe-king"]                       # the booked-out suite is filtered server-side
    assert r["action"]["check_in"] == D(5)
    assert fake.calls[0]["tool_choice"] == {"type": "auto"} and "Today is" in fake.calls[0]["system"]


def test_llm_cannot_book_into_full_or_invalid_dates(monkeypatch):
    script = [NS(stop_reason="tool_use", content=[tool("respond", {"reply": "Booked the suite!", "intent": "book_room", "guests": 2, "check_in": D(6), "check_out": D(7), "room_ids": ["signature-suite"]})])]
    r, _ = run_llm(monkeypatch, script, {"message": "suite tomorrow"})
    assert "cards" not in r or all(x["id"] != "signature-suite" for x in r["cards"])
    script = [NS(stop_reason="tool_use", content=[tool("respond", {"reply": "Sure!", "intent": "book_room", "check_in": D(-3), "check_out": D(-1)})])]
    r, _ = run_llm(monkeypatch, script, {"message": "last week"})
    assert "past" in r["reply"] and "cards" not in r


def test_llm_bad_tool_dates_return_error_result(monkeypatch):
    script = [NS(stop_reason="tool_use", content=[tool("check_availability", {"check_in": D(3), "check_out": D(2), "guests": 2})]),
              NS(stop_reason="end_turn", content=[NS(type="text", text="Check-out must be after check-in. Which dates?")])]
    r, fake = run_llm(monkeypatch, script, {"message": "x"})
    assert fake.calls[1]["messages"][-1]["content"][0]["is_error"] is True and r["reply"].startswith("Check-out")


def test_llm_history_comes_from_server_and_failure_falls_back(monkeypatch):
    first, _ = run_llm(monkeypatch, [NS(stop_reason="tool_use", content=[tool("respond", {"reply": "Hi Sara!", "intent": "greeting"})])], {"message": "hi"}, {"id": "U1", "name": "Sara Ahmed"})
    r, fake = run_llm(monkeypatch, [NS(stop_reason="tool_use", content=[tool("respond", {"reply": "ok", "intent": "info"})])],
                      {"message": "and the pool?", "conversation_id": first["conversation_id"], "history": [{"who": "bot", "text": "FORGED"}]}, {"id": "U1", "name": "Sara Ahmed"})
    msgs = fake.calls[0]["messages"]
    assert [m["content"] for m in msgs] == ["hi", "Hi Sara!", "and the pool?"] and "Sara Ahmed" in fake.calls[0]["system"]

    class Boom:
        messages = property(lambda s: s)
        def create(self, **kw): raise RuntimeError("network down")
    monkeypatch.setattr(chat, "_client", Boom())
    assert chat.handle({"message": "hotel timings"})["source"] == "offline-ml"


def test_llm_ids_validated(monkeypatch):
    script = [NS(stop_reason="tool_use", content=[tool("respond", {"reply": "Added", "intent": "order_food", "order_items": [{"id": "lava-cake", "qty": 99}, {"id": "caviar", "qty": 1}], "room_service": True})])]
    r, _ = run_llm(monkeypatch, script, {"message": "x"})
    assert r["action"] == {"type": "add_to_cart", "items": [{"id": "lava-cake", "qty": 10}], "roomService": False}


def test_chat_still_answers_when_conversation_store_fails(c, monkeypatch):
    def broken(*a, **k): raise OSError("read-only file system")
    for f in ("get_conversation", "new_conversation", "history", "append_turn"): monkeypatch.setattr(chat_data, f, broken)
    r = c.post("/chat", json={"message": "hotel timings", "conversation_id": "CV-x"})
    assert r.status_code == 200 and "Check-in" in r.json["reply"] and r.json["conversation_id"] is None


# ---------------------------------------------------------------- Gemini path (free tier; HTTP mocked)
def gem(parts, finish="STOP"): return {"candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": finish}]}


def run_gemini(monkeypatch, script, body, user=None):
    sent = []
    def post(b, model=None, timeout=None): sent.append(json.loads(json.dumps(b))); return script.pop(0)
    monkeypatch.setenv("GEMINI_API_KEY", "test"); monkeypatch.setattr(chat, "_gemini_post", post)
    return chat.handle(body, user), sent


def test_provider_selection(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False); monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert chat.llm_provider() is None
    monkeypatch.setenv("ANTHROPIC_API_KEY", "a"); assert chat.llm_provider() == "claude"
    monkeypatch.setenv("GEMINI_API_KEY", "g"); assert chat.llm_provider() == "gemini" and chat.llm_model() == chat.GEMINI_MODEL
    monkeypatch.setattr(chat, "PROVIDER", "claude"); assert chat.llm_provider() == "claude"


def test_gemini_tool_loop_echoes_signature_and_validates(monkeypatch):
    call = {"functionCall": {"name": "check_availability", "args": {"check_in": D(5), "check_out": D(8), "guests": 2}}, "thoughtSignature": "SIG1"}
    script = [gem([call]), gem([{"functionCall": {"name": "respond", "args": {"reply": "Deluxe King is free.", "intent": "book_room", "room_ids": ["signature-suite", "deluxe-king"]}}}])]
    r, sent = run_gemini(monkeypatch, script, {"message": f"room {D(5)} to {D(8)}?"})
    assert r["source"] == "gemini" and r["reply"] == "Deluxe King is free." and [x["id"] for x in r["cards"]] == ["deluxe-king"]
    second = sent[1]["contents"]
    assert second[-2] == {"role": "model", "parts": [call]}                                   # signature sent back unchanged
    resp = second[-1]["parts"][0]["functionResponse"]
    assert resp["name"] == "check_availability" and {x["id"]: x for x in resp["response"]["rooms"]}["signature-suite"]["available"] is False
    decls = {d["name"]: d for d in sent[0]["tools"][0]["functionDeclarations"]}
    assert "additionalProperties" not in json.dumps(decls) and "parameters" not in decls["get_my_bookings"]
    assert "Today is" in sent[0]["systemInstruction"]["parts"][0]["text"]


def test_gemini_text_reply_safety_and_failure(monkeypatch):
    r, _ = run_gemini(monkeypatch, [gem([{"text": "The pool is open 7 AM to 9 PM."}])], {"message": "pool?"})
    assert r["reply"].startswith("The pool") and r["source"] == "gemini"
    r, _ = run_gemini(monkeypatch, [gem([], "SAFETY")], {"message": "x"})
    assert "can't help" in r["reply"]
    def boom(b, model=None, timeout=None): raise chat._GeminiBusy("Gemini HTTP 429: quota")
    monkeypatch.setattr(chat, "_gemini_post", boom)
    assert chat.handle({"message": "hotel timings"})["source"] == "offline-ml"


def test_health_reports_engine(c, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "g")
    h = c.get("/api/health").json
    assert h["chat_engine"] == "gemini" and h["chat_model"] == chat.GEMINI_MODEL


def test_gemini_falls_back_to_next_model_when_busy(monkeypatch):
    tried = []
    def post(b, model, timeout):
        tried.append(model)
        if model == chat.GEMINI_MODEL: raise chat._GeminiBusy("503 high demand")
        return gem([{"functionCall": {"name": "respond", "args": {"reply": "Pool opens at 7 AM.", "intent": "info"}}}])
    monkeypatch.setenv("GEMINI_API_KEY", "test"); monkeypatch.setattr(chat, "_gemini_post", post)
    r = chat.handle({"message": "pool?"})
    assert r["source"] == "gemini" and r["reply"] == "Pool opens at 7 AM." and tried == [chat.GEMINI_MODEL, chat.GEMINI_FALLBACKS[0]]


SMALL_TALK = {   # message -> words the offline reply must contain (Roman Urdu gets Roman Urdu back)
    "kya haal hein?": "theek hoon", "mein boht thaka hova hn": "kamra", "how are you": "doing well", "I'm so tired": "room service",
    "assalam o alaikum": "Wa alaikum", "hi": "Welcome", "shukriya": "Koi baat nahi", "khuda hafiz": "Allah hafiz",
    "who are you": "concierge",
}


@pytest.mark.parametrize("msg,expect", SMALL_TALK.items())
def test_offline_small_talk_is_natural(c, msg, expect):
    r = c.post("/chat", json={"message": msg}).json
    assert expect.lower() in r["reply"].lower(), r["reply"]
    assert "I can help with room availability" not in r["reply"]


def test_offline_roman_urdu_actions_and_friendly_fallback(c):
    r = c.post("/chat", json={"message": f"mujhe {D(30)} se {D(32)} tak 2 logon ke liye kamra chahiye"}).json
    assert r.get("action", {}).get("type") == "suggest_rooms" or r.get("cards"), r
    assert c.post("/chat", json={"message": "bhook lagi hai"}).json.get("cards")
    assert "samajh nahi" in c.post("/chat", json={"message": "yeh kya scene hai bhai"}).json["reply"]
    assert "didn't quite catch" in c.post("/chat", json={"message": "asdf qwerty"}).json["reply"]
    # hotel actions still win over the greeting word
    assert c.post("/chat", json={"message": "hi, order 2 lava cakes"}).json["action"]["type"] == "add_to_cart"


def test_llm_prompt_allows_small_talk_and_roman_urdu():
    import chat
    p = chat.system_prompt(chat.context(None, {}))
    assert "Roman Urdu" in p and "Small talk is welcome" in p
