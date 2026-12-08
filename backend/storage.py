"""Read-only view of the hotel's data for the AI services (services.py, chat.py).

Replaces the old SQLite key->JSON store. The data now lives in Postgres tables (see db.py); this module only assembles
the same dictionary shape the AI code has always read. It is server-internal and never sent to a browser as-is.
"""
import os

import db, records, state


def snapshot():
    try:
        with db.get_conn() as conn:
            s = {k: db.doc(conn, k) for k in db.DOC_KEYS}
            for c in records.TABLES:
                s[c] = records.list_all(conn, c)
            s["history"], s["sales"] = state.history(conn), state.sales(conn)
            return s
    except db.ConfigError:            # DATABASE_URL not configured (e.g. unit tests of the ML models alone)
        return {}


def version():
    try:
        with db.get_conn() as conn:
            return db.version(conn)
    except db.ConfigError:
        return 0


def engine():
    """Which store is configured (reported by /api/health)."""
    return "postgres" if (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")) else None
