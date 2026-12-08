import json, os, tempfile
os.environ.pop("ANTHROPIC_API_KEY", None)
import pytest
import app as A

@pytest.fixture(scope="module")
def c():
    A.services.ensure_models(); return A.app.test_client()

def test_sentiment(c):
    pos = c.post("/predict-sentiment", json={"review": "Absolutely loved the room, staff were friendly and the food was delicious"}).json
    neg = c.post("/predict-sentiment", json={"review": "The room was dirty, the staff were rude and the soup was cold"}).json
    assert pos["label"] == "Positive" and neg["label"] == "Negative" and 0.5 <= pos["confidence"] <= 1

def test_sentiment_validation(c):
    assert c.post("/predict-sentiment", json={"review": "  "}).status_code == 400
    assert c.post("/predict-sentiment", data="not json").status_code == 400

def test_price_weekend_costs_more_than_midweek(c):
    wk = c.post("/predict-price", json={"room_type": "deluxe-king", "date": "2027-03-06", "occupancy": .7}).json   # Saturday
    md = c.post("/predict-price", json={"room_type": "deluxe-king", "date": "2027-03-09", "occupancy": .7}).json   # Tuesday
    assert wk["suggested_price"] > md["suggested_price"] and wk["factors"]
    assert c.post("/predict-price", json={"room_type": "nope"}).status_code == 400

def test_price_rises_with_occupancy(c):
    lo = c.post("/predict-price", json={"room_type": "heritage", "date": "2027-05-05", "occupancy": .3}).json["suggested_price"]
    hi = c.post("/predict-price", json={"room_type": "heritage", "date": "2027-05-05", "occupancy": .95}).json["suggested_price"]
    assert hi > lo

def test_cancellation_risk_ordering(c):
    risky = c.post("/predict-cancellation", json={"checkIn": "2027-06-01", "checkOut": "2027-06-07", "created": "2027-01-01", "rate": 400, "guests": 1, "deposit": False}).json
    safe = c.post("/predict-cancellation", json={"checkIn": "2027-06-01", "checkOut": "2027-06-02", "created": "2027-05-28", "rate": 150, "guests": 3, "deposit": True, "requests": "crib"}).json
    assert risky["probability"] > safe["probability"] and risky["level"] in ("Medium", "High") and safe["level"] == "Low"

def test_state_cannot_be_written_anonymously(c):
    # the old open PUT /api/state let anyone replace every account; it now needs a staff session (see test_secure_backend.py)
    assert c.put("/api/state", json={"changes": {"users": {"upsert": [{"id": "X", "role": "admin"}]}}}).status_code == 401

def test_chat_offline_flows(c):
    r = c.post("/chat", json={"message": "order 2 lava cakes"}).json
    assert r["source"] == "offline-ml" and r["action"]["items"] == [{"id": "lava-cake", "qty": 2}]
    assert c.post("/chat", json={"message": "check my bill"}).json["action"]["type"] == "login"      # anonymous: bills are private
    assert c.post("/chat", json={"message": "book a room for 3 guests"}).json["cards"]
    assert c.post("/chat", json={}).status_code == 400

def test_recommend_and_forecast_shapes(c):
    assert len(c.get("/recommend?guest_id=U1&hour=20").json["dishes"]) == 8
    assert "forecast" in c.get("/forecast-food").json

def test_backend_source_not_exposed(c):
    assert c.get("/backend/app.py").status_code == 404 and c.get("/backend/data/seed.json").status_code == 404 and c.get("/backend/db.py").status_code == 404
