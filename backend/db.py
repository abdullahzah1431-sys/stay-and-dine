"""Stay&Dine — Postgres access, schema and one-time setup.

Connection: one env var, DATABASE_URL (Neon: use the *pooled* connection string). Postgres only; there is no SQLite
fallback because double bookings are prevented by a Postgres exclusion constraint.

    python backend/db.py init            create/upgrade the schema, load the hotel catalogue, create the first manager
    python backend/db.py init --demo     same, plus the demo guests/bookings/orders/reviews
Setting SEED_DEMO_DATA=true does the --demo part automatically on first start (only into a database with no bookings).

Every table that mirrors a front-end collection keeps authoritative columns (ids, dates, status, money, owner) plus
`data jsonb` holding the rest of the record exactly as the front end shapes it, so the approved UI keeps working
unchanged while the server enforces the rules that matter.
"""
import json, os, sys
from contextlib import contextmanager
from datetime import date, datetime, timedelta

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

ROOT = os.path.dirname(os.path.abspath(__file__))
SEED_FILE = os.path.join(ROOT, "data", "seed.json")


class ConfigError(RuntimeError):
    """A missing or invalid deployment setting; its message is safe to show and says how to fix it."""


def database_url():
    url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
    if not url:
        raise ConfigError("DATABASE_URL is not set. Point it at a Postgres database (Neon pooled connection string in production).")
    return url


def connect():
    # prepare_threshold=None: required by PgBouncer/Neon pooled endpoints (no server-side prepared statements)
    return psycopg.connect(database_url(), row_factory=dict_row, prepare_threshold=None, connect_timeout=10)


def request_conn():
    """One autocommit connection per HTTP request (closed by close_request_conn). Wrap writes in `with conn.transaction():`."""
    from flask import g
    if "sd_conn" not in g:
        g.sd_conn = psycopg.connect(database_url(), row_factory=dict_row, prepare_threshold=None, connect_timeout=10, autocommit=True)
    return g.sd_conn


def close_request_conn(_exc=None):
    from flask import g
    c = g.pop("sd_conn", None)
    if c is not None:
        c.close()


@contextmanager
def get_conn():
    """A connection inside one transaction: committed on success, rolled back on any exception."""
    conn = connect()
    try:
        with conn.transaction():
            yield conn
    finally:
        conn.close()


# ------------------------------------------------------------------ JSON documents (admin-managed configuration)
DOC_KEYS = ["catalog", "settings", "roles", "units", "tables", "inventory", "suppliers", "purchaseOrders", "stockMoves",
            "promos", "guestMeta", "kb", "priceOverrides", "notifications"]
DOC_DEFAULTS = {"guestMeta": {}, "priceOverrides": {}}


def doc(conn, key, default=None):
    row = conn.execute("SELECT value FROM documents WHERE key=%s", (key,)).fetchone()
    if row is None:
        return default if default is not None else DOC_DEFAULTS.get(key, [])
    return row["value"]


def doc_for_update(conn, key, default=None):
    """Read a document and lock its row until the transaction ends (use before read-modify-write)."""
    row = conn.execute("SELECT value FROM documents WHERE key=%s FOR UPDATE", (key,)).fetchone()
    return row["value"] if row else (DOC_DEFAULTS.get(key, []) if default is None else default)


def set_doc(conn, key, value):
    conn.execute("INSERT INTO documents (key, value, updated_at) VALUES (%s, %s, now()) "
                 "ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_at=now()", (key, Jsonb(value)))
    bump(conn)


def bump(conn):
    """Increase the change counter the front end polls (GET /api/state/version)."""
    conn.execute("UPDATE meta SET value = value + 1 WHERE key='version'")


def version(conn):
    r = conn.execute("SELECT value FROM meta WHERE key='version'").fetchone()
    return r["value"] if r else 0


# ------------------------------------------------------------------ schema
SCHEMA = r"""
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value bigint NOT NULL);
INSERT INTO meta VALUES ('version', 1) ON CONFLICT DO NOTHING;
INSERT INTO meta VALUES ('schema', 0) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS documents (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('guest', 'admin')),
  staff_role text,
  disabled boolean NOT NULL DEFAULT false,
  favorites jsonb NOT NULL DEFAULT '[]',
  data jsonb NOT NULL DEFAULT '{}',          -- title, shift, phone, diet, joined, lastLogin
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'guest' OR staff_role IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

-- user_id is the bill owner: a users.id for online guests, or a walk-in key ("W…") created by staff
CREATE TABLE IF NOT EXISTS bookings (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  guest_name text NOT NULL,
  room_id text NOT NULL,
  room_no text NOT NULL,
  check_in date NOT NULL,
  check_out date NOT NULL,
  guests int NOT NULL CHECK (guests BETWEEN 1 AND 20),
  rate numeric(10,2) NOT NULL CHECK (rate >= 0),
  status text NOT NULL CHECK (status IN ('Confirmed', 'Checked in', 'Checked out', 'Cancelled', 'No-show')),
  paid boolean NOT NULL DEFAULT false,
  created date NOT NULL DEFAULT current_date,
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  -- the hard guarantee: one physical room can never hold two live bookings on the same night
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (room_no WITH =, daterange(check_in, check_out) WITH &&)
    WHERE (status IN ('Confirmed', 'Checked in'))
);
CREATE INDEX IF NOT EXISTS bookings_user_idx ON bookings (user_id);
CREATE INDEX IF NOT EXISTS bookings_dates_idx ON bookings (check_in, check_out);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  guest_name text NOT NULL,
  items jsonb NOT NULL,
  mode text NOT NULL CHECK (mode IN ('Dine-in', 'Room Service', 'Takeaway')),
  status text NOT NULL CHECK (status IN ('Received', 'Preparing', 'Ready', 'Delivered', 'Cancelled')),
  total numeric(10,2) NOT NULL DEFAULT 0,
  paid boolean NOT NULL DEFAULT false,
  created timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created);

CREATE TABLE IF NOT EXISTS reservations (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  guest_name text NOT NULL,
  date date NOT NULL,
  time text NOT NULL CHECK (time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  people int NOT NULL CHECK (people BETWEEN 1 AND 50),
  status text NOT NULL CHECK (status IN ('Confirmed', 'Seated', 'Completed', 'No-show', 'Cancelled')),
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservations_date_idx ON reservations (date);

CREATE TABLE IF NOT EXISTS reviews (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  date date NOT NULL DEFAULT current_date,
  data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  amount numeric(10,2) NOT NULL,
  date timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id);

CREATE TABLE IF NOT EXISTS adjustments (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  amount numeric(10,2) NOT NULL,
  paid boolean NOT NULL DEFAULT false,
  date date NOT NULL DEFAULT current_date,
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS adjustments_user_idx ON adjustments (user_id);

CREATE TABLE IF NOT EXISTS audit (
  id text PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  by_name text NOT NULL,
  by_user text,
  role text NOT NULL DEFAULT '',
  action text NOT NULL,
  detail text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_at_idx ON audit (at DESC);

CREATE TABLE IF NOT EXISTS chat_conversations (
  id text PRIMARY KEY,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  session_key text,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  message_count int NOT NULL DEFAULT 0,
  engine text,
  memory jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS chat_conversations_last_idx ON chat_conversations (last_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id bigserial PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  text text NOT NULL,
  intent text,
  source text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_conv_idx ON chat_messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS login_attempts (email text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_attempts_idx ON login_attempts (email, at);

UPDATE meta SET value = GREATEST(value, 1) WHERE key = 'schema';
"""


def migrate(conn):
    conn.execute(SCHEMA)


# ------------------------------------------------------------------ seed data
def _load_seed():
    with open(SEED_FILE) as f:
        return json.load(f)


def _shift_dates(obj, days):
    """Move every date in the demo data forward so the demo always looks current."""
    if not days:
        return obj
    def mv(s):
        try:
            if len(s) == 10:
                return (date.fromisoformat(s) + timedelta(days=days)).isoformat()
            if len(s) >= 19 and s[4] == "-" and s[10] == "T":
                return (datetime.fromisoformat(s.replace("Z", "+00:00")) + timedelta(days=days)).isoformat().replace("+00:00", "Z")
        except ValueError:
            pass
        return s
    if isinstance(obj, dict):
        return {k: (mv(v) if isinstance(v, str) and k in ("checkIn", "checkOut", "created", "date", "joined", "expires", "at") else _shift_dates(v, days)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_shift_dates(x, days) for x in obj]
    return obj


def production_config(seed):
    """The hotel's own configuration from the approved front end: catalogue, settings, roles, rooms, tables, menu stock links.
    Demo-only content (sample guests, suppliers, purchase orders, fake history) is left out."""
    d = seed["db"]
    units = [{**u, "hk": "Clean", "assignee": "", "note": ""} for u in d["units"]]
    inventory = [{**i, "supplier": ""} for i in d["inventory"]]
    promos = [{**p, "uses": 0} for p in d["promos"]]
    return {"catalog": d["catalog"], "settings": d["settings"], "roles": d["roles"], "units": units, "tables": d["tables"],
            "inventory": inventory, "promos": promos, "kb": d["kb"], "priceOverrides": {}, "guestMeta": {},
            "suppliers": [], "purchaseOrders": [], "stockMoves": [], "notifications": []}


_ready = False


def ensure_ready():
    """Run once per process (cold start): create/upgrade the schema, load the hotel catalogue if the database is empty,
    and create the first general manager from ADMIN_EMAIL / ADMIN_PASSWORD when no manager exists yet.
    Idempotent and safe when several instances start at once (advisory lock). No terminal step is needed."""
    global _ready
    if _ready:
        return
    import auth
    with get_conn() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(724501)")
        migrate(conn)
        have = {r["key"] for r in conn.execute("SELECT key FROM documents").fetchall()}
        for k, v in production_config(_load_seed()).items():
            if k not in have:
                set_doc(conn, k, v)
        email, pw = os.environ.get("ADMIN_EMAIL", "").strip(), os.environ.get("ADMIN_PASSWORD", "")
        has_gm = conn.execute("SELECT 1 FROM users WHERE role='admin' AND staff_role='General manager' AND NOT disabled LIMIT 1").fetchone()
        if email and pw and not has_gm and not conn.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s)", (email,)).fetchone():
            if len(pw) < 10:
                raise ConfigError("ADMIN_PASSWORD must be at least 10 characters. Change it in Vercel > Settings > Environment Variables and redeploy.")
            auth.create_user(conn, name=os.environ.get("ADMIN_NAME") or "General Manager", email=email, password=pw, role="admin",
                             staff_role="General manager", extra={"title": "General Manager", "joined": date.today().isoformat()})
        if demo_enabled():
            seed_demo(conn)                      # SEED_DEMO_DATA=true: sample accounts + data for demos (empty database only)
    _ready = True


def demo_enabled():
    return os.environ.get("SEED_DEMO_DATA", "").strip().lower() in ("1", "true", "yes", "on")


def seed_demo(conn, d=None):
    """Load the prototype's sample guests, staff, bookings, orders, reservations and reviews (passwords hashed).
    Only runs on a database that has no bookings yet, so it never touches real data. Returns the emails created."""
    import auth, orders, records
    if conn.execute("SELECT 1 FROM bookings LIMIT 1").fetchone():
        return []
    if d is None:
        seed = _load_seed()
        d = _shift_dates(seed["db"], (date.today() - date.fromisoformat(seed["generated"])).days)
        # sample suppliers/POs/guest notes and housekeeping states go with the sample data
        for k in ("units", "inventory", "promos", "suppliers", "purchaseOrders", "guestMeta"):
            set_doc(conn, k, d[k])
    created = []
    for u in d["users"]:
        if not conn.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s) OR id=%s", (u["email"], u["id"])).fetchone():
            extra = {k: v for k, v in u.items() if k not in ("id", "name", "email", "password", "role", "staffRole", "disabled")}
            auth.create_user(conn, uid=u["id"], name=u["name"], email=u["email"], password=u["password"], role=u["role"],
                             staff_role=u.get("staffRole") or ("General manager" if u["role"] == "admin" else None), extra=extra)
            created.append(u["email"])
    for coll in ("bookings", "orders", "reservations", "reviews", "payments", "adjustments"):
        for rec in d[coll]:
            extra = {"total": orders.price_items(conn, rec["items"], check_available=False)[1]} if coll == "orders" else None
            records.upsert(conn, coll, rec, extra)
    for uid_, favs in d["favorites"].items():
        conn.execute("UPDATE users SET favorites=%s WHERE id=%s", (Jsonb(favs), uid_))
    bump(conn)
    return created


def init(demo=False, admin_email=None, admin_password=None, admin_name=None):
    import auth, records
    seed = _load_seed()
    with get_conn() as conn:
        migrate(conn)
        have = {r["key"] for r in conn.execute("SELECT key FROM documents").fetchall()}
        cfg = production_config(seed)
        if demo:
            shift = (date.today() - date.fromisoformat(seed["generated"])).days
            d = _shift_dates(seed["db"], shift)
            cfg.update({k: d[k] for k in ("units", "inventory", "promos", "suppliers", "purchaseOrders", "guestMeta")})
        for k, v in cfg.items():
            if k not in have:
                set_doc(conn, k, v)
        created = []
        if admin_email and admin_password:
            if not conn.execute("SELECT 1 FROM users WHERE lower(email)=lower(%s)", (admin_email,)).fetchone():
                auth.create_user(conn, name=admin_name or "General Manager", email=admin_email, password=admin_password,
                                 role="admin", staff_role="General manager", extra={"title": "General Manager", "joined": date.today().isoformat()})
                created.append(admin_email)
        if demo:
            created += seed_demo(conn, d)
        bump(conn)
    return created


if __name__ == "__main__":
    sys.path.insert(0, ROOT)
    try:
        from dotenv import load_dotenv; load_dotenv(os.path.join(ROOT, ".env"))
    except ImportError:
        pass
    if len(sys.argv) < 2 or sys.argv[1] != "init":
        print(__doc__); sys.exit(1)
    demo = "--demo" in sys.argv
    email, pw = os.environ.get("ADMIN_EMAIL"), os.environ.get("ADMIN_PASSWORD")
    if pw and len(pw) < 10:
        sys.exit("ADMIN_PASSWORD must be at least 10 characters.")
    made = init(demo=demo, admin_email=email, admin_password=pw, admin_name=os.environ.get("ADMIN_NAME"))
    print("Schema ready." + (f" Accounts created: {', '.join(made)}" if made else " No new accounts."))
    if not email and not demo:
        print("Tip: set ADMIN_EMAIL and ADMIN_PASSWORD and run again to create the first general manager.")
