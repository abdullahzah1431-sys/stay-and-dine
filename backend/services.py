"""The AI modules behind the REST endpoints. Models are loaded once; shared state comes from storage.snapshot()."""
import json, math, os
from datetime import date, datetime, timedelta

import numpy as np

from ml import portable
from ml.features import PRICE_FEATURES, PRICE_LABELS, SEASON, CANCEL_FEATURES, price_features, cancel_features, parse_day
import storage

ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.join(ROOT, "models")
_static = json.load(open(os.path.join(ROOT, "data", "catalog.json")))
_models = {}


def ensure_models():
    """Load the pre-trained models shipped in backend/models/portable.json (rebuild with `python -m ml.train` in backend/).
    Inference runs on numpy only (ml/portable.py), so scikit-learn is a training-time dependency, not a runtime one.
    Training here only happens locally when the file is missing: on Vercel the file system is read-only and a cold
    start cannot afford the training time, so a missing model file is a deploy error."""
    path = os.path.join(MODEL_DIR, "portable.json")
    if not os.path.exists(path):
        if os.environ.get("VERCEL"):
            raise RuntimeError("backend/models/portable.json is missing: run `python -m ml.train` in backend/ and commit backend/models")
        from ml import train
        train.train_all()
    _models.update(portable.load(path))


def model(name):
    if not _models:
        ensure_models()
    return _models[name]


def metrics():
    p = os.path.join(MODEL_DIR, "metrics.json")
    return json.load(open(p)) if os.path.exists(p) else {}


# ------------------------------------------------------------------ catalogue (managed by staff in the console, falls back to the shipped data)
def catalog(state=None):
    s = state if state is not None else storage.snapshot()
    c = s.get("catalog") or {}
    rooms = [r for r in (c.get("rooms") or _static["rooms"]) if r.get("active", True)]
    dishes = [d for d in (c.get("dishes") or _static["dishes"]) if d.get("active", True)]
    return {"rooms": rooms, "dishes": dishes, "hotel": c.get("hotel") or _static["hotel"]}


class ValidationError(ValueError):
    pass


# ------------------------------------------------------------------ 2 · sentiment
def sentiment(review):
    if not isinstance(review, str) or not review.strip():
        raise ValidationError("'review' must be a non-empty string")
    pipe = model("sentiment")
    text = review.strip()[:5000]
    p_pos = float(pipe.predict_proba([text])[0][1])
    label = "Positive" if p_pos >= .5 else "Negative"
    conf = max(p_pos, 1 - p_pos)
    score = math.log(max(p_pos, 1e-6) / max(1 - p_pos, 1e-6))        # log-odds, positive = happy
    return {"label": label, "confidence": round(conf, 2), "score": round(score, 2)}


# ------------------------------------------------------------------ 3 · dynamic pricing
def _occupancy(state, day, today):
    hist = state.get("history") or []
    if day == today and hist:
        return float(hist[-1]["occupancy"])
    ds = day.isoformat()
    on_books = sum(1 for b in state.get("bookings", []) if b.get("status") != "Cancelled" and b.get("checkIn", "") <= ds < b.get("checkOut", ""))
    wk = (day.weekday() + 1) % 7 in (5, 6)
    units = len(state.get("units") or []) or 118
    return min(.97, max(.56 + (.17 if wk else 0) + on_books * .012, on_books / units))


def price(body):
    state = storage.snapshot(); rooms = catalog(state)["rooms"]
    rid = body.get("room_type")
    room = next((r for r in rooms if r["id"] == rid), None)
    if rid and not room:
        raise ValidationError(f"unknown room_type '{rid}'. Valid: {', '.join(r['id'] for r in rooms)}")
    room = room or rooms[0]
    today = date.today(); day = parse_day(body.get("date"))
    occ = body.get("occupancy")
    if occ is not None:
        try: occ = float(occ)
        except (TypeError, ValueError): raise ValidationError("'occupancy' must be a number between 0 and 1")
        if not 0 <= occ <= 1: raise ValidationError("'occupancy' must be between 0 and 1")
    else:
        occ = _occupancy(state, day, today)
    f = price_features(room, day, occ, today)
    m = model("price")
    x = np.array([[f[k] for k in PRICE_FEATURES]])
    mult = math.exp(float(m.predict(x)[0]))
    factors = []
    for k, coef in zip(PRICE_FEATURES, m.coef_):
        eff = (math.exp(coef * f[k]) - 1) * 100
        if abs(eff) < .5: continue
        label = PRICE_LABELS[k]
        if k == "occ_delta": label = f"Occupancy {round(occ * 100)}%"
        if k == "season_log": label = "Peak season" if SEASON[day.month - 1] >= 1.1 else "Low season" if SEASON[day.month - 1] < .95 else "Shoulder season"
        factors.append({"factor": label, "effect": round(eff)})
    base = room["base"]
    return {"room_type": room["id"], "base": base, "occupancy": round(occ, 2), "suggested_price": int(round(base * mult / 5) * 5 - 1), "factors": factors}


# ------------------------------------------------------------------ 4 · cancellation
def cancellation(b):
    if not isinstance(b, dict) or not b.get("checkIn") or not b.get("checkOut"):
        raise ValidationError("'checkIn' and 'checkOut' (YYYY-MM-DD) are required")
    try:
        if parse_day(b["checkOut"]) <= parse_day(b["checkIn"]) and str(b["checkOut"]) < str(b["checkIn"]):
            raise ValidationError("'checkOut' must not be before 'checkIn'")
    except ValueError:
        raise ValidationError("dates must be YYYY-MM-DD")
    pack = model("cancellation"); m, scale = pack["model"], pack["scale"]
    f = cancel_features(b)
    x = np.array([[f[k] for k in CANCEL_FEATURES]], dtype=float) / scale
    p = float(m.predict_proba(x)[0][1])
    level = "High" if p >= .5 else "Medium" if p >= .25 else "Low"
    reasons = []
    if f["lead_days"] > 45: reasons.append(f"Booked {int(f['lead_days'])} days ahead")
    if not f["deposit"]: reasons.append("No deposit")
    if f["nights"] >= 4: reasons.append(f"{int(f['nights'])}-night stay")
    if f["has_requests"]: reasons.append("Has special requests (lowers risk)")
    return {"level": level, "probability": round(p, 2), "reasons": reasons}


# ------------------------------------------------------------------ 5 · recommendations (content-based + item-item collaborative filtering)
def _active_stay(state, uid):
    t = date.today().isoformat()
    cand = [b for b in state.get("bookings", []) if b.get("userId") == uid and b.get("status") not in ("Cancelled", "Checked out") and b.get("checkOut", "") >= t]
    return sorted(cand, key=lambda b: b["checkIn"])[0] if cand else None


def recommend(guest_id, hour=None):
    state = storage.snapshot(); cat = catalog(state)
    dishes = [d for d in cat["dishes"] if not d.get("soldOut")]; rooms = cat["rooms"]
    hour = datetime.now().hour if hour is None else hour
    gid = guest_id or "anon"
    orders = state.get("orders", [])
    past = [i["id"] for o in orders if o.get("userId") == gid for i in o.get("items", [])]
    favs = (state.get("favorites") or {}).get(gid, [])
    by_id = {d["id"]: d for d in dishes}
    past_dishes = [by_id[i] for i in past if i in by_id]
    likes_veg = bool(past_dishes) and sum(d["veg"] for d in past_dishes) / len(past_dishes) > .6
    likes_spicy = any(d["spicy"] for d in past_dishes)
    daypart = "breakfast" if hour < 11 else "lunch" if hour < 16 else "dinner" if hour < 22 else "late"

    # item-item cosine similarity from everybody's order history ("guests who ordered X also ordered Y")
    ids = list(by_id); idx = {d: i for i, d in enumerate(ids)}
    users = sorted({o.get("userId") for o in orders if o.get("userId")})
    M = np.zeros((len(users), len(ids)))
    for o in orders:
        if o.get("userId") in users:
            for it in o.get("items", []):
                if it["id"] in idx: M[users.index(o["userId"]), idx[it["id"]]] += it.get("qty", 1)
    norms = np.linalg.norm(M, axis=0); norms[norms == 0] = 1
    sim = (M.T @ M) / np.outer(norms, norms) if len(users) else np.zeros((len(ids), len(ids)))
    mine = [idx[i] for i in set(past) if i in idx]

    boost = {"breakfast": {"Drinks": 3, "Starters": 1}, "lunch": {"Main": 2, "Starters": 1.5}, "dinner": {"Main": 2.5, "Desserts": 1.2}, "late": {"Desserts": 2.5, "Drinks": 1.5}}[daypart]
    why_part = {"breakfast": "Great for the morning", "lunch": "A lunchtime favourite", "dinner": "Chef's pick for dinner", "late": "Perfect late-night treat"}[daypart]
    scored = []
    for d in dishes:
        s = d["rating"] * 2 + (1.5 if d.get("popular") else 0)
        why = "Popular with guests this week" if d.get("popular") else f"Rated {d['rating']} by diners"
        if d["id"] in favs: s += 3; why = "One of your favourites"
        if d["id"] in past: s += 1.5; why = "You ordered this before"
        if d["cat"] in boost:
            s += boost[d["cat"]]
            if d["id"] not in favs and d["id"] not in past: why = why_part
        if likes_veg and d["veg"]: s += 1.5; why = "Matches your vegetarian picks"
        if likes_spicy and d["spicy"]: s += 1; why = "You like a bit of heat"
        if mine:
            cf = float(np.mean([sim[idx[d["id"]], j] for j in mine if j != idx[d["id"]]] or [0]))
            if cf > .15 and d["id"] not in past: s += 2 * cf; why = "Guests with similar orders loved this"
        scored.append({"type": "dish", "id": d["id"], "score": round(s, 2), "reason": why})
    scored.sort(key=lambda x: -x["score"])

    stay = _active_stay(state, gid)
    rscored = []
    for r in rooms:
        s = r["rating"] * 2; why = f"Rated {r['rating']} by {r['reviews']} guests"
        if stay and r["id"] == stay.get("roomId"): s -= 3
        if r["type"] == "Suite": s += .8; why = "Upgrade pick for longer stays"
        if "view" in r.get("amenities", []): s += 1; why = "Guests love the sea view"
        rscored.append({"type": "room", "id": r["id"], "score": round(s, 2), "reason": why})
    rscored.sort(key=lambda x: -x["score"])
    return {"guest_id": guest_id, "daypart": daypart, "dishes": scored[:8], "rooms": rscored[:3]}


# ------------------------------------------------------------------ 6 · food demand forecast (trend + learned weekend uplift, 80% interval)
def forecast():
    state = storage.snapshot(); sales = state.get("sales") or {}; dishes = catalog(state)["dishes"]
    tomorrow = date.today() + timedelta(days=1); wk_t = (tomorrow.weekday() + 1) % 7 in (5, 6)
    # estimate the weekend uplift from the data itself
    wk_vals, wd_vals = [], []
    for s in sales.values():
        for i, v in enumerate(s):
            d = date.today() - timedelta(days=len(s) - i)
            ((wk_vals if (d.weekday() + 1) % 7 in (5, 6) else wd_vals)).append(v)
    uplift = float(np.mean(wk_vals) / np.mean(wd_vals)) if wk_vals and wd_vals and np.mean(wd_vals) > 0 else 1.3
    out = []
    for d in dishes:
        s = np.array(sales.get(d["id"]) or [0], dtype=float); n = len(s)
        days = [date.today() - timedelta(days=n - i) for i in range(n)]
        adj = np.array([v / (uplift if (dd.weekday() + 1) % 7 in (5, 6) else 1) for v, dd in zip(s, days)])
        if n >= 4:
            slope, icpt = np.polyfit(np.arange(n), adj, 1)
            resid = adj - (slope * np.arange(n) + icpt); sd = float(resid.std(ddof=2)) if n > 2 else 0
            pred = slope * n + icpt
        else:
            pred, sd = float(adj.mean()), float(adj.std())
        pred = max(1.0, pred * (uplift if wk_t else 1)); half = 1.28 * sd * (uplift if wk_t else 1)
        out.append({"dish_id": d["id"], "name": d["name"], "category": d["cat"], "last_7_avg": round(float(s[-7:].mean()), 1),
                    "expected_portions": int(round(pred)), "low": max(0, int(round(pred - half))), "high": int(round(pred + half))})
    out.sort(key=lambda x: -x["expected_portions"])
    return {"date": tomorrow.isoformat(), "weekend": wk_t, "forecast": out}
