"""Train every model the Stay&Dine API serves and write them to backend/models/.

    python -m ml.train                        # synthetic data (works out of the box)
    python -m ml.train --reviews reviews.csv  # real reviews: CSV with columns  text,label  (label: Positive/Negative or 1/0)

The synthetic generators exist so the project runs without a dataset. For the report, say so plainly, and swap in real data
(e.g. a public hotel-review set from Kaggle) via --reviews: the serving code does not change.
"""
import argparse, json, math, os, random
import joblib, numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score, r2_score, mean_absolute_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline

from .features import PRICE_FEATURES, CANCEL_FEATURES, price_features, cancel_features, parse_day
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "models")
rng = random.Random(42); np.random.seed(42)
CATALOG = json.load(open(os.path.join(ROOT, "data", "catalog.json")))

# ------------------------------------------------------------------ 1 · sentiment
ASPECTS = ["room", "bed", "bathroom", "check-in", "front desk", "breakfast", "pool", "location", "Wi-Fi", "air conditioning", "view",
           "service", "staff", "dinner", "pasta", "steak", "burger", "dessert", "coffee", "room service", "restaurant", "waiter", "soup", "salmon"]
POS_S = ["The {a} was {p}.", "Loved the {a}, it was {p}.", "{A} was absolutely {p}.", "Really {p} {a} and friendly people.", "I would happily recommend the {a}.",
         "The {a} exceeded our expectations, {p} all around.", "Everything about the {a} was {p}.", "Not a single problem with the {a}, it was {p}.",
         "The {a} was not bad at all, actually {p}.", "Such a {p} {a}, we enjoyed it a lot."]
NEG_S = ["The {a} was {n}.", "Very disappointed with the {a}, it was {n}.", "{A} was {n} and nobody cared.", "I did not enjoy the {a}, it was {n}.",
         "The {a} was not {p}.", "Would not recommend the {a}, {n}.", "We complained about the {a} but it stayed {n}.", "Expected much better, the {a} was {n}.",
         "The {a} wasn't {p} and the price was too high.", "Honestly the {a} was {n}, never again."]
POS_W = ["excellent", "amazing", "perfect", "lovely", "delicious", "spotless", "comfortable", "wonderful", "fantastic", "superb", "great", "beautiful", "clean", "tasty", "heavenly", "impressive", "smooth", "fresh", "friendly", "helpful"]
NEG_W = ["terrible", "awful", "dirty", "noisy", "rude", "cold", "overcooked", "bland", "slow", "broken", "overpriced", "disappointing", "horrible", "uncomfortable", "mediocre", "unhelpful", "smelly", "poor", "late", "bad"]
POS_X = ["Would stay again.", "Great value.", "Highly recommended.", "Made our anniversary special.", "The AI assistant made ordering easy.", "One bill for room and restaurant was handy."]
NEG_X = ["Will not be back.", "Not worth the money.", "Management did nothing.", "We waited far too long.", "A real letdown."]


def _sent(tmpl, pos):
    a = rng.choice(ASPECTS)
    return tmpl.format(a=a, A=a[0].upper() + a[1:], p=rng.choice(POS_W), n=rng.choice(NEG_W))


def make_review(positive):
    n_main, n_other = rng.randint(1, 3), rng.choice([0, 0, 1])      # a minority of reviews are mixed
    main, other = (POS_S, NEG_S) if positive else (NEG_S, POS_S)
    parts = [_sent(rng.choice(main), positive) for _ in range(n_main)] + [_sent(rng.choice(other), not positive) for _ in range(n_other)]
    rng.shuffle(parts)
    if rng.random() < .4: parts.append(rng.choice(POS_X if positive else NEG_X))
    text = " ".join(parts)
    if rng.random() < .1: text = text.lower()
    return text


def train_sentiment(path=None):
    if path:
        import csv
        rows = list(csv.DictReader(open(path, encoding="utf8")))
        X = [r["text"] for r in rows]
        y = [1 if str(r["label"]).strip().lower() in ("1", "positive", "pos", "true") else 0 for r in rows]
        src = f"real data: {os.path.basename(path)} ({len(rows)} reviews)"
    else:
        y = [i % 2 for i in range(5000)]; X = [make_review(bool(v)) for v in y]
        flip = rng.sample(range(len(y)), int(.03 * len(y)))            # 3 % label noise, like real star-rating ambiguity
        for i in flip: y[i] = 1 - y[i]
        src = "synthetic (5,000 generated reviews, 3% label noise)"
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=1, stratify=y)
    pipe = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True), LogisticRegression(C=4, max_iter=1000))
    pipe.fit(Xtr, ytr); pred = pipe.predict(Xte)
    joblib.dump(pipe, os.path.join(OUT, "sentiment.joblib"))
    return {"data": src, "accuracy": round(accuracy_score(yte, pred), 3), "f1": round(f1_score(yte, pred), 3), "algorithm": "TF-IDF (1-2 grams) + logistic regression"}


# ------------------------------------------------------------------ 3 · dynamic pricing (transparent log-linear model)
def train_price():
    rows, ys = [], []
    today = date.today()
    for _ in range(12000):
        room = rng.choice(CATALOG["rooms"]); day = today + timedelta(days=rng.randint(0, 120))
        occ = min(.99, max(.2, np.random.beta(5, 3)))
        f = price_features(room, day, occ, today)
        # "market truth" the model must learn: the pricing rules revenue managers use, plus market noise
        mult = (1 + f["occ_delta"] * .8) * (1.1 if f["weekend"] else 1) * math.exp(f["season_log"])
        mult *= 1.06 if f["suite_weekend"] else (.93 if f["suite"] else 1)
        mult *= 1.03 if f["standard"] and f["weekend"] else (.98 if f["standard"] else 1)
        mult *= 1.03 if room["type"] == "Deluxe" else 1
        mult *= 1.05 if f["view"] else 1
        mult *= 1.06 if f["event_high"] else (.96 if f["event_low"] else 1)
        mult *= 1.04 if f["last_minute"] else (.95 if f["early_booking"] else 1)
        rows.append([f[k] for k in PRICE_FEATURES]); ys.append(math.log(mult) + np.random.normal(0, .02))
    X, y = np.array(rows), np.array(ys)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=1)
    m = Ridge(alpha=1e-3).fit(Xtr, ytr); p = m.predict(Xte)
    m = Ridge(alpha=1e-3).fit(X, y)
    joblib.dump(m, os.path.join(OUT, "price.joblib"))
    return {"data": "synthetic (12,000 room-nights from revenue-management rules + noise)", "r2": round(r2_score(yte, p), 3),
            "mae_percent": round(mean_absolute_error(yte, p) * 100, 2), "algorithm": "Ridge regression on log(price/base) — each coefficient is a readable pricing factor"}


# ------------------------------------------------------------------ 4 · cancellation
def train_cancel():
    rows, ys = [], []
    today = date.today()
    for _ in range(8000):
        lead = int(min(180, np.random.exponential(35))); nights = rng.choice([1, 1, 2, 2, 3, 3, 4, 5, 7])
        ci = today + timedelta(days=rng.randint(0, 90))
        b = {"checkIn": ci.isoformat(), "checkOut": (ci + timedelta(days=nights)).isoformat(), "created": (ci - timedelta(days=lead)).isoformat(),
             "requests": "x" if rng.random() < .35 else "", "deposit": rng.random() < .45, "rate": rng.choice([149, 189, 209, 229, 329, 449]), "guests": rng.choice([1, 2, 2, 3, 4])}
        f = cancel_features(b)
        z = -2.1 + f["lead_days"] * .022 + .45 * f["long_stay"] - .6 * f["has_requests"] - .9 * f["deposit"] + .35 * (1 - f["deposit"]) + .25 * f["high_rate"] - .2 * f["group"] + .15 * f["weekend_arrival"]
        rows.append([f[k] for k in CANCEL_FEATURES]); ys.append(int(rng.random() < 1 / (1 + math.exp(-z))))
    X, y = np.array(rows, dtype=float), np.array(ys)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=1, stratify=y)
    scale = np.array([100.0, 7.0, 1, 1, 1, 1, 1, 1])                   # keep coefficients comparable
    m = LogisticRegression(C=10, max_iter=2000).fit(Xtr / scale, ytr)
    auc = roc_auc_score(yte, m.predict_proba(Xte / scale)[:, 1])
    m = LogisticRegression(C=10, max_iter=2000).fit(X / scale, y)
    joblib.dump({"model": m, "scale": scale}, os.path.join(OUT, "cancellation.joblib"))
    return {"data": f"synthetic (8,000 bookings, {int(y.mean() * 100)}% cancelled)", "roc_auc": round(auc, 3), "algorithm": "Logistic regression"}


# ------------------------------------------------------------------ 1 · chatbot intent classifier
INTENTS = {
    "book_room": ["book a room", "i need a room for {n} guests", "room for {n} people {m} nights", "any rooms available", "available suites", "reserve a room for tonight", "i want to stay for {m} nights",
                  "do you have a sea view room", "book me a suite", "i'd like to book a stay", "check room availability", "cheapest room for {n}", "room for two next weekend"],
    "order_food": ["order {q} {dish} to my room", "add a {dish} to my cart", "i want {q} {dish}", "get me a {dish}", "bring {q} {dish} please", "can i order {dish}", "i'm craving {dish}", "send a {dish} upstairs", "i'd like {q} {dish} and a {dish2}", "add {q} {dish}"],
    "reserve_table": ["book a table for {n} at {t}", "reserve a table", "table for {n} tonight", "dinner reservation at {t}", "can i get a table for {n} people", "reserve a table for {n} at {t} pm", "i want to book a table", "table for two at 8"],
    "check_bill": ["check my bill", "how much do i owe", "show my invoice", "what are my charges", "what's my total", "my bill please", "open my bill", "how much is my bill so far", "charges so far"],
    "recommend": ["recommend something", "what should i eat", "i'm hungry", "suggest a dessert", "what's good here", "any vegetarian options", "something spicy", "suggest a drink", "what do you recommend", "best dish", "what's popular"],
    "hours": ["what time is check-in", "check out time", "when is breakfast", "pool hours", "is the gym open", "what are the restaurant hours", "opening hours", "hotel timings", "when does room service stop", "what time do you open"],
    "late_checkout": ["late check out", "can i check out late", "late checkout please", "extend my checkout", "stay past 11 am"],
    "wifi": ["wifi password", "is there free internet", "how do i connect to wi-fi", "internet not working", "wifi"],
    "parking": ["is there parking", "airport pickup", "can you arrange a taxi", "valet parking cost", "transfer from the airport", "where can i park"],
    "menu": ["show me the menu", "what food do you have", "open the menu", "what's on the menu", "restaurant menu", "what can i order"],
    "greeting": ["hello", "hi", "hey there", "good morning", "good evening", "hi concierge", "hey"],
    "thanks": ["thank you", "thanks a lot", "thanks", "great, thank you so much", "appreciate it"],
    "other": ["what's the weather", "tell me a joke", "who won the match", "what is the capital of france", "how do i fix my laptop", "can you write me a poem", "what is the meaning of life", "asdf qwerty", "how tall is the eiffel tower", "translate this sentence"],
}


def train_intent():
    dishes = [d["name"].lower() for d in CATALOG["dishes"]] + ["latte", "lava cake", "burger", "pizza"]
    X, y = [], []
    for intent, temps in INTENTS.items():
        for t in temps:
            for _ in range(14):
                s = t.format(n=rng.choice(["1", "2", "3", "4", "two", "six"]), m=rng.choice(["1", "2", "3", "5"]), q=rng.choice(["1", "2", "3", "a", "two"]),
                             dish=rng.choice(dishes), dish2=rng.choice(dishes), t=rng.choice(["7", "7:30", "8", "20:00", "9pm"]))
                if rng.random() < .25: s = rng.choice(["please ", "hey, ", "can you ", "could you "]) + s
                X.append(s); y.append(intent)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=1, stratify=y)
    pipe = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True), LogisticRegression(C=20, max_iter=2000))
    pipe.fit(Xtr, ytr); acc = accuracy_score(yte, pipe.predict(Xte))
    pipe.fit(X, y); joblib.dump(pipe, os.path.join(OUT, "intent.joblib"))
    return {"data": f"template-generated utterances ({len(X)} across {len(INTENTS)} intents)", "accuracy": round(acc, 3), "algorithm": "TF-IDF + logistic regression intent classifier, regex entity extraction"}


def export_portable():
    """Write models/portable.json: the learned parameters the server loads with numpy only (see ml/portable.py)."""
    from . import portable
    ms = {n: joblib.load(os.path.join(OUT, n + ".joblib")) for n in ("sentiment", "price", "cancellation", "intent")}
    portable.export(ms, os.path.join(OUT, "portable.json"))


def train_all(reviews=None):
    os.makedirs(OUT, exist_ok=True)
    metrics = {"sentiment": train_sentiment(reviews), "price": train_price(), "cancellation": train_cancel(), "intent": train_intent()}
    json.dump(metrics, open(os.path.join(OUT, "metrics.json"), "w"), indent=2)
    export_portable()
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--reviews", help="CSV of real reviews (text,label)"); a = ap.parse_args()
    print(json.dumps(train_all(a.reviews), indent=2))
