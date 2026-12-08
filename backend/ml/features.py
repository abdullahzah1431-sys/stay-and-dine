"""Feature engineering shared by training (ml/train.py) and serving (app.py) so the two can never drift apart."""
import math
from datetime import date, datetime

SEASON = [1.10, 1.12, 1.15, 1.05, 0.96, 0.92, 0.95, 0.96, 0.90, 0.98, 1.03, 1.14]  # Jan..Dec demand index

PRICE_FEATURES = ["occ_delta", "weekend", "season_log", "suite", "suite_weekend", "standard", "view",
                  "event_high", "event_low", "last_minute", "early_booking"]
PRICE_LABELS = {
    "occ_delta": "Occupancy", "weekend": "Weekend demand", "season_log": "Season", "suite": "Suites soft midweek",
    "suite_weekend": "Suite weekend demand", "standard": "Value-room demand", "view": "Sea-view premium",
    "event_high": "Local events nearby", "event_low": "Quiet week in the area",
    "last_minute": "Last-minute booking", "early_booking": "Early booking",
}


def parse_day(s):
    """Accepts 'YYYY-MM-DD' or an ISO datetime; returns a date. Falls back to today."""
    if not s:
        return date.today()
    try:
        return datetime.fromisoformat(str(s)[:19]).date()
    except ValueError:
        return date.today()


def local_demand_index(day):
    """Deterministic stand-in for a local-events feed (same hash the front-end demo used)."""
    h = 7
    for ch in day.isoformat():
        h = (h * 31 + ord(ch)) % 997
    return h / 997


def price_features(room, day, occupancy, today=None):
    today = today or date.today()
    dow = (day.weekday() + 1) % 7            # JS convention: Sunday = 0
    weekend = 1.0 if dow in (5, 6) else 0.0
    lead = (day - today).days
    ev = local_demand_index(day)
    is_suite = room["type"] == "Suite"
    return {
        "occ_delta": occupancy - 0.65,
        "weekend": weekend,
        "season_log": math.log(SEASON[day.month - 1]),
        "suite": 0.0 if weekend or not is_suite else 1.0,
        "suite_weekend": 1.0 if (is_suite and weekend) else 0.0,
        "standard": 1.0 if room["type"] == "Standard" else 0.0,
        "view": 1.0 if "view" in room.get("amenities", []) else 0.0,
        "event_high": 1.0 if ev > 0.7 else 0.0,
        "event_low": 1.0 if ev < 0.25 else 0.0,
        "last_minute": 1.0 if lead <= 2 else 0.0,
        "early_booking": 1.0 if lead > 45 else 0.0,
    }


CANCEL_FEATURES = ["lead_days", "nights", "long_stay", "has_requests", "deposit", "high_rate", "group", "weekend_arrival"]


def cancel_features(b):
    ci = parse_day(b.get("checkIn")); co = parse_day(b.get("checkOut"))
    created = parse_day(b.get("created")) if b.get("created") else date.today()
    lead = max(0, (ci - created).days)
    nights = max(1, (co - ci).days)
    return {
        "lead_days": lead, "nights": nights, "long_stay": 1.0 if nights >= 4 else 0.0,
        "has_requests": 1.0 if b.get("requests") else 0.0, "deposit": 1.0 if b.get("deposit") else 0.0,
        "high_rate": 1.0 if (b.get("rate") or 0) > 300 else 0.0, "group": 1.0 if (b.get("guests") or 1) >= 3 else 0.0,
        "weekend_arrival": 1.0 if ((ci.weekday() + 1) % 7) in (5, 6) else 0.0,
    }
