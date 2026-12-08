"""The numpy-only models used in production must give the same answers as the scikit-learn models they were exported from."""
import os, random
import numpy as np
import pytest

sk = pytest.importorskip("sklearn")
import joblib
from ml import portable
from ml.features import PRICE_FEATURES, CANCEL_FEATURES

M = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
TEXTS = ["Absolutely loved the room, staff were friendly", "The soup was cold and the waiter rude", "", "!!!", "book a table for 4 at 8pm",
         "I'd like two burgers and a latte to room 204", "what time is check-out?", "Café crème was très bon", "not bad at all, actually great",
         "THE POOL WAS DIRTY", "room service please", "cancel my booking", "do you have a sea view suite for 3 nights"]


@pytest.fixture(scope="module")
def both():
    return {n: joblib.load(os.path.join(M, n + ".joblib")) for n in ("sentiment", "intent", "price", "cancellation")}, portable.load(os.path.join(M, "portable.json"))


@pytest.mark.parametrize("name", ["sentiment", "intent"])
def test_text_models_match(both, name):
    sk_m, pt = both; rng = random.Random(0)
    words = " ".join(TEXTS).split()
    docs = TEXTS + [" ".join(rng.choice(words) for _ in range(rng.randint(1, 12))) for _ in range(300)]
    a, b = sk_m[name].predict_proba(docs), pt[name].predict_proba(docs)
    assert np.allclose(a, b, atol=1e-9)
    assert list(sk_m[name].classes_) == list(pt[name].classes_)


def test_price_and_cancellation_match(both):
    sk_m, pt = both; rng = np.random.default_rng(0)
    X = rng.normal(size=(200, len(PRICE_FEATURES)))
    assert np.allclose(sk_m["price"].predict(X), pt["price"].predict(X)) and np.allclose(sk_m["price"].coef_, pt["price"].coef_)
    Xc = rng.normal(size=(200, len(CANCEL_FEATURES))) * 3
    assert np.allclose(sk_m["cancellation"]["model"].predict_proba(Xc), pt["cancellation"]["model"].predict_proba(Xc), atol=1e-12)
    assert np.allclose(sk_m["cancellation"]["scale"], pt["cancellation"]["scale"])
