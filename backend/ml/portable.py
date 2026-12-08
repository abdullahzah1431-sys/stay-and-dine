"""Dependency-light inference for the trained models (numpy only, no scikit-learn / scipy at runtime).

Why: scikit-learn + scipy add ~150 MB to the serverless bundle, which pushes the Vercel function over its size
limit and slows every cold start. All four models are linear (TF-IDF + logistic regression, ridge regression,
scaled logistic regression), so `ml.train` exports their learned parameters to models/portable.json and this
module reproduces sklearn's predict / predict_proba exactly (checked against sklearn in tests/test_portable.py).
"""
import json, math, re
import numpy as np


# ------------------------------------------------------------------ runtime classes (same API the services use)
class Tfidf:
    def __init__(self, d):
        self.vocab = d["vocabulary"]; self.idf = np.asarray(d["idf"], dtype=float)
        self.ngram = tuple(d["ngram_range"]); self.sublinear = d["sublinear_tf"]; self.lowercase = d["lowercase"]
        self.token = re.compile(d["token_pattern"]); self.norm = d["norm"]

    def transform_one(self, doc):
        if self.lowercase: doc = doc.lower()
        toks = self.token.findall(doc)
        lo, hi = self.ngram; counts = {}
        for n in range(lo, hi + 1):
            for i in range(len(toks) - n + 1):
                j = self.vocab.get(toks[i] if n == 1 else " ".join(toks[i:i + n]))
                if j is not None: counts[j] = counts.get(j, 0) + 1
        v = np.zeros(len(self.idf))
        for j, c in counts.items():
            v[j] = (1 + math.log(c)) if self.sublinear else c
        v *= self.idf
        if self.norm == "l2":
            n = np.linalg.norm(v)
            if n > 0: v /= n
        return v


class Logistic:
    def __init__(self, d):
        self.coef = np.asarray(d["coef"], dtype=float); self.intercept = np.asarray(d["intercept"], dtype=float)
        self.classes_ = np.asarray(d["classes"], dtype=object)

    def predict_proba(self, X):
        z = np.asarray(X, dtype=float) @ self.coef.T + self.intercept
        if self.coef.shape[0] == 1:                       # binary: sigmoid, columns [neg, pos]
            p = 1 / (1 + np.exp(-z[:, 0])); return np.column_stack([1 - p, p])
        z = z - z.max(axis=1, keepdims=True); e = np.exp(z)   # multinomial softmax
        return e / e.sum(axis=1, keepdims=True)


class TextPipeline:
    """TF-IDF -> logistic regression, called with a list of strings like an sklearn Pipeline."""
    def __init__(self, d):
        self.vec = Tfidf(d["tfidf"]); self.clf = Logistic(d["clf"]); self.classes_ = self.clf.classes_

    def predict_proba(self, docs):
        return self.clf.predict_proba(np.vstack([self.vec.transform_one(t) for t in docs]))


class Linear:
    def __init__(self, d):
        self.coef_ = np.asarray(d["coef"], dtype=float); self.intercept_ = float(d["intercept"])

    def predict(self, X):
        return np.asarray(X, dtype=float) @ self.coef_ + self.intercept_


def load(path):
    d = json.load(open(path))
    return {"sentiment": TextPipeline(d["sentiment"]), "intent": TextPipeline(d["intent"]), "price": Linear(d["price"]),
            "cancellation": {"model": Logistic(d["cancellation"]["model"]), "scale": np.asarray(d["cancellation"]["scale"], dtype=float)}}


# ------------------------------------------------------------------ export (training time only: needs scikit-learn)
def _tfidf(v):
    if v.analyzer != "word" or v.strip_accents or v.stop_words or v.preprocessor or v.tokenizer or v.use_idf is False:
        raise ValueError("unsupported TfidfVectorizer option for portable export")
    return {"vocabulary": {k: int(i) for k, i in v.vocabulary_.items()}, "idf": v.idf_.tolist(), "ngram_range": list(v.ngram_range),
            "sublinear_tf": bool(v.sublinear_tf), "lowercase": bool(v.lowercase), "token_pattern": v.token_pattern, "norm": v.norm}


def _logistic(m):
    return {"coef": m.coef_.tolist(), "intercept": m.intercept_.tolist(), "classes": [c.item() if hasattr(c, "item") else c for c in m.classes_]}


def _pipe(p):
    vec, clf = p.steps[0][1], p.steps[-1][1]
    return {"tfidf": _tfidf(vec), "clf": _logistic(clf)}


def export(models, path):
    out = {"sentiment": _pipe(models["sentiment"]), "intent": _pipe(models["intent"]),
           "price": {"coef": models["price"].coef_.tolist(), "intercept": float(models["price"].intercept_)},
           "cancellation": {"model": _logistic(models["cancellation"]["model"]), "scale": np.asarray(models["cancellation"]["scale"]).tolist()}}
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
