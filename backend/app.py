"""Stay&Dine backend — Flask.

Serves the front end AND the API from one origin (so there is no CORS setup in production):
    python app.py            ->  http://localhost:5000
"""
import os, sys, time
from flask import Flask, jsonify, request, send_from_directory, abort
from flask_cors import CORS
import psycopg

try:
    from dotenv import load_dotenv; load_dotenv()
except ImportError:
    pass

import services, chat, chat_data, db, api, auth

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))      # the front-end project folder
PUBLIC = {"css", "js", "assets"}                                         # only these are served: never backend/ or the database

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024
# Same origin in production (Vercel serves the front end and the API together), so no CORS is needed there.
# CORS_ORIGINS lists extra origins allowed to call the API (comma-separated). Unset: "*" locally, none on Vercel.
_cors = os.environ.get("CORS_ORIGINS", "" if os.environ.get("VERCEL") else "*").strip()
if _cors:
    _origins = [o.strip() for o in _cors.split(",") if o.strip()]
    # cookies (the login session) are only allowed for explicitly listed origins, never for "*"
    CORS(app, origins=_origins, supports_credentials="*" not in _origins)
app.register_blueprint(api.bp)
import admin_api  # noqa: E402  staff console endpoints (/api/admin/*)
app.register_blueprint(admin_api.bp)
app.teardown_appcontext(db.close_request_conn)


def config_problem():
    """A plain-English description of missing production settings, or None."""
    if not (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")):
        return "DATABASE_URL is not set. Add your Neon connection string in Vercel > Settings > Environment Variables, then redeploy."
    if os.environ.get("VERCEL") and not os.environ.get("SECRET_KEY"):
        return "SECRET_KEY is not set. Add a long random value in Vercel > Settings > Environment Variables, then redeploy."
    return None


@app.before_request
def _setup_once():
    # first request of a fresh instance: create tables / first manager if needed (cheap no-op afterwards)
    p = request.path
    if (p.startswith(("/api/", "/chat", "/predict-", "/recommend", "/forecast-"))) and not config_problem():
        db.ensure_ready()


@app.after_request
def _security_headers(resp):
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    if request.path.startswith("/api/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    return resp


def body_json():
    data = request.get_json(silent=True)
    if not isinstance(data, dict): raise services.ValidationError("request body must be a JSON object")
    return data


@app.errorhandler(services.ValidationError)
def _bad(e): return jsonify({"error": str(e)}), 400
@app.errorhandler(413)
def _big(e): return jsonify({"error": "payload too large"}), 413
@app.errorhandler(404)
def _nf(e): return jsonify({"error": "not found"}), 404
@app.errorhandler(psycopg.OperationalError)
def _db_down(e):
    app.logger.error("database unavailable: %s", e); return jsonify({"error": "The database is unavailable. Please try again shortly."}), 503
@app.errorhandler(db.ConfigError)
def _misconfigured(e):
    app.logger.error("configuration error: %s", e); return jsonify({"error": str(e)}), 503
@app.errorhandler(Exception)
def _boom(e):
    if hasattr(e, "code") and isinstance(e.code, int) and e.code < 500: return jsonify({"error": e.description}), e.code
    app.logger.exception(e); return jsonify({"error": "internal error"}), 500


# ---------------------------------------------------------------- the six AI endpoints the front end already calls
@app.post("/chat")
def chat_ep(): return jsonify(chat.handle(body_json(), auth.current_user()))      # identity from the session cookie, never from the body

@app.post("/predict-sentiment")
def sentiment_ep(): return jsonify(services.sentiment(body_json().get("review")))

@app.post("/predict-price")
def price_ep(): return jsonify(services.price(body_json()))

@app.post("/predict-cancellation")
def cancel_ep(): return jsonify(services.cancellation(body_json()))

@app.get("/recommend")
def recommend_ep():
    hour = request.args.get("hour", type=int)
    return jsonify(services.recommend(request.args.get("guest_id") or None, hour if hour is not None and 0 <= hour < 24 else None))

@app.get("/forecast-food")
def forecast_ep(): return jsonify(services.forecast())


# ---------------------------------------------------------------- chatbot conversation review (staff with the "ai" section)
@app.get("/api/admin/chat/conversations")
@auth.require_staff("ai")
def chat_list():
    return jsonify(chat_data.list_conversations(request.args.get("limit", 50, type=int), request.args.get("offset", 0, type=int), request.args.get("user_id") or None))

@app.get("/api/admin/chat/conversations/<cid>")
@auth.require_staff("ai")
def chat_get(cid):
    c = chat_data.conversation_messages(cid)
    return (jsonify(c), 200) if c else (jsonify({"error": "not found"}), 404)

@app.delete("/api/admin/chat/conversations/<cid>")
@auth.require_staff("ai")
def chat_delete(cid):
    if not chat_data.delete_conversation(cid): return jsonify({"error": "not found"}), 404
    with db.get_conn() as conn: auth.audit(conn, "Deleted chatbot conversation", cid)
    return jsonify({"ok": True})


# ---------------------------------------------------------------- persistence + status
@app.get("/api/health")
def health():
    problem, v, db_ok = config_problem(), 0, None
    if not problem:
        try:
            v = db.version(db.request_conn()); db_ok = "postgres"
        except Exception as e:                   # report, don't crash: the front end uses this to find the backend
            app.logger.error("health: database check failed: %s", e); problem = "Can't reach the database: check DATABASE_URL."
    return jsonify({"ok": True, "problem": problem, "db": db_ok, "chat_engine": chat.llm_provider() or "offline-ml",
                    "chat_model": chat.llm_model(), "state_version": v, "time": time.time()})

@app.get("/api/models")
def models_ep(): return jsonify(services.metrics())


# ---------------------------------------------------------------- front end
@app.get("/")
def index():
    r = send_from_directory(ROOT, "index.html", max_age=0)
    r.headers["Cache-Control"] = "no-cache"                 # always pick up a new deploy
    return r

@app.get("/<path:p>")
def assets(p):
    if p.split("/")[0] not in PUBLIC: abort(404)
    # file names are not content-hashed: images/fonts/vendor libs can be cached for a day, our own css/js must revalidate
    long = p.startswith(("assets/img/", "assets/vendor/"))
    r = send_from_directory(ROOT, p, max_age=86400 if long else 0)
    if not long: r.headers["Cache-Control"] = "no-cache"
    return r


if __name__ == "__main__":
    services.ensure_models()
    print(f"Stay&Dine running on http://localhost:{os.environ.get('PORT', 5000)}  ·  chat engine: {chat.llm_provider() + ' (' + chat.llm_model() + ')' if chat.llm_enabled() else 'offline ML (set GEMINI_API_KEY for the free Gemini model)'}")
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 5000)), debug=os.environ.get("FLASK_DEBUG") == "1")
