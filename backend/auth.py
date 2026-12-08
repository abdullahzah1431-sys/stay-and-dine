"""Stay&Dine — server-side authentication and role-based access.

* Passwords are stored as salted scrypt hashes (werkzeug); plain passwords never reach the database or the browser.
* A session is a signed, expiring token (itsdangerous + SECRET_KEY) carried in an httpOnly cookie "sd_session".
  `Authorization: Bearer <token>` is accepted too. Tokens are stateless (fine for serverless), but every request
  re-reads the user, so disabling an account or changing its password ends its sessions at once.
* Staff permissions come from the "roles" document in the database (staff role -> console sections), the same map the
  console's Staff & roles screen edits.
"""
import hashlib, os, secrets, time
from datetime import datetime, timezone
from functools import wraps

from flask import g, request, jsonify
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from psycopg.types.json import Jsonb
from werkzeug.security import generate_password_hash, check_password_hash

import db

COOKIE = "sd_session"
MAX_AGE = int(os.environ.get("SESSION_DAYS", "7")) * 86400
MAX_FAILS, FAIL_WINDOW_MIN = 8, 15
EMAIL_RE = r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$"
# A fixed hash so a login for an unknown email costs the same time as a wrong password (no account probing by timing)
_DUMMY_HASH = generate_password_hash("not-a-real-password")


class AuthError(Exception):
    def __init__(self, message, status=401):
        super().__init__(message); self.status = status


def _secret():
    key = os.environ.get("SECRET_KEY")
    if not key:
        if os.environ.get("VERCEL") or os.environ.get("FLASK_ENV") == "production":
            raise db.ConfigError("SECRET_KEY is not set. Add a long random value in Vercel > Settings > Environment Variables, then redeploy.")
        key = os.environ.setdefault("SECRET_KEY", "dev-only-" + secrets.token_hex(16))   # dev: sessions reset on restart
    return key


def _serializer():
    return URLSafeTimedSerializer(_secret(), salt="staydine-session")


def _fingerprint(password_hash):
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]


def hash_password(pw):
    return generate_password_hash(pw, method="scrypt")


def validate_password(pw, min_len=6):
    if not isinstance(pw, str) or len(pw) < min_len:
        raise AuthError(f"Use at least {min_len} characters for your password.", 400)
    if len(pw) > 200:
        raise AuthError("That password is too long.", 400)


# ------------------------------------------------------------------ users
def public_user(row):
    """The user as the front end expects it (never includes the password hash)."""
    if not row:
        return None
    u = dict(row.get("data") or {})
    u.update({"id": row["id"], "name": row["name"], "email": row["email"], "role": row["role"]})
    if row.get("staff_role"):
        u["staffRole"] = row["staff_role"]
    if row.get("disabled"):
        u["disabled"] = True
    return u


def new_id(prefix):
    return prefix + secrets.token_hex(3).upper()


def create_user(conn, *, name, email, password, role="guest", staff_role=None, extra=None, uid=None, password_hash=None):
    email = (email or "").strip()
    import re
    if not re.match(EMAIL_RE, email):
        raise AuthError("Enter a valid email address.", 400)
    name = (name or "").strip()
    if len(name) < 2 or len(name) > 120:
        raise AuthError("Enter your full name.", 400)
    if password_hash is None:
        validate_password(password)
        password_hash = hash_password(password)
    if conn.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s)", (email,)).fetchone():
        raise AuthError("An account with this email already exists. Log in instead.", 409)
    uid = uid or new_id("U" if role == "guest" else "S")
    row = conn.execute(
        "INSERT INTO users (id, email, name, password_hash, role, staff_role, data) VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING *",
        (uid, email, name, password_hash, role, staff_role if role == "admin" else None, Jsonb(extra or {}))).fetchone()
    db.bump(conn)
    return row


def get_user(conn, uid):
    return conn.execute("SELECT * FROM users WHERE id=%s", (uid,)).fetchone()


def _too_many_fails(conn, email):
    r = conn.execute("SELECT count(*) AS n FROM login_attempts WHERE email=lower(%s) AND at > now() - make_interval(mins => %s)",
                     (email, FAIL_WINDOW_MIN)).fetchone()
    return r["n"] >= MAX_FAILS


def login(conn, email, password):
    """Check credentials. The caller records a failed attempt (outside its rolled-back transaction) on a 401."""
    email = str(email or "").strip()
    if not email or not isinstance(password, str) or not password:
        raise AuthError("Enter your email and password.", 400)
    if _too_many_fails(conn, email):
        raise AuthError(f"Too many attempts. Try again in {FAIL_WINDOW_MIN} minutes.", 429)
    row = conn.execute("SELECT * FROM users WHERE lower(email)=lower(%s)", (email,)).fetchone()
    if not row:
        check_password_hash(_DUMMY_HASH, password)
        raise AuthError("We couldn't find an account with that email.")
    if not check_password_hash(row["password_hash"], password):
        raise AuthError("That password doesn't match. Try again or reset it.")
    if row["disabled"]:
        raise AuthError("This account is disabled. Please contact your manager.", 403)
    conn.execute("DELETE FROM login_attempts WHERE email=lower(%s) OR at < now() - interval '1 day'", (email,))
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    row = conn.execute("UPDATE users SET data = data || jsonb_build_object('lastLogin', %s::text) WHERE id=%s RETURNING *", (now, row["id"])).fetchone()
    return row


def issue_token(row):
    return _serializer().dumps({"uid": row["id"], "fp": _fingerprint(row["password_hash"])})


def set_session_cookie(resp, token):
    secure = os.environ.get("COOKIE_SECURE", "0" if os.environ.get("FLASK_DEBUG") == "1" else "1") == "1"
    resp.set_cookie(COOKIE, token, max_age=MAX_AGE, httponly=True, secure=secure, samesite="Lax", path="/")
    return resp


def clear_session_cookie(resp):
    resp.delete_cookie(COOKIE, path="/")
    return resp


def _token_from_request():
    h = request.headers.get("Authorization", "")
    if h.lower().startswith("bearer "):
        return h[7:].strip()
    return request.cookies.get(COOKIE)


def current_user():
    """The signed-in user as a public dict ({id, name, email, role, staffRole, ...}) or None. Cached per request."""
    if "sd_user" in g:
        return g.sd_user
    g.sd_user = None
    tok = _token_from_request()
    if tok:
        try:
            data = _serializer().loads(tok, max_age=MAX_AGE)
        except (BadSignature, SignatureExpired):
            data = None
        if data:
            row = get_user(db.request_conn(), data.get("uid"))
            if row and not row["disabled"] and data.get("fp") == _fingerprint(row["password_hash"]):
                g.sd_user = public_user(row)
    return g.sd_user


# ------------------------------------------------------------------ roles
def sections_for(user, conn=None):
    """Console sections this user may use (empty for guests)."""
    if not user or user.get("role") != "admin":
        return set()
    roles = db.doc(conn or db.request_conn(), "roles", {})
    r = roles.get(user.get("staffRole") or "General manager")
    if r is None:
        # a staff role missing from the map: only general managers keep full access
        return set(ALL_SECTIONS) if (user.get("staffRole") or "General manager") == "General manager" else set()
    return set(r)


def can(user, section, conn=None):
    return section in sections_for(user, conn)


ALL_SECTIONS = ["dashboard", "reports", "bookings", "housekeeping", "guests", "orders", "reservations", "menu", "inventory", "billing",
                "pricing", "promotions", "forecasts", "reviews", "rooms", "staff", "settings", "ai", "audit"]


def require_login(fn):
    @wraps(fn)
    def w(*a, **k):
        if not current_user():
            return jsonify({"error": "Please log in first."}), 401
        return fn(*a, **k)
    return w


def require_staff(*sections):
    """Allow staff whose role grants ANY of the given sections (no sections = any staff member)."""
    def deco(fn):
        @wraps(fn)
        def w(*a, **k):
            u = current_user()
            if not u:
                return jsonify({"error": "Please log in first."}), 401
            if u.get("role") != "admin":
                return jsonify({"error": "Staff access only."}), 403
            if sections and not (sections_for(u) & set(sections)):
                return jsonify({"error": "Your role doesn't allow this."}), 403
            return fn(*a, **k)
        return w
    return deco


def audit(conn, action, detail="", user=None):
    user = user if user is not None else current_user()
    conn.execute("INSERT INTO audit (id, by_name, by_user, role, action, detail) VALUES (%s,%s,%s,%s,%s,%s)",
                 (new_id("AU-"), user["name"] if user else "Guest", user["id"] if user else None,
                  (user.get("staffRole") or "Guest") if user else "", str(action)[:120], str(detail)[:500]))
