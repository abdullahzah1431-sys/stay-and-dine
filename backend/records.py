"""Mapping between the front end's record shapes and the Postgres tables.

Each collection has authoritative columns (listed below) plus `data jsonb` for the rest of the record. Reading merges the
columns back over `data`, so the browser receives exactly the objects js/store.js has always used.
"""
from datetime import date, datetime
from decimal import Decimal

from psycopg.types.json import Jsonb

# collection -> (table, [(front-end field, column)], date-like fields)
TABLES = {
    "bookings": ("bookings", [("id", "id"), ("userId", "user_id"), ("guestName", "guest_name"), ("roomId", "room_id"), ("roomNo", "room_no"),
                              ("checkIn", "check_in"), ("checkOut", "check_out"), ("guests", "guests"), ("rate", "rate"), ("status", "status"),
                              ("paid", "paid"), ("created", "created")]),
    "orders": ("orders", [("id", "id"), ("userId", "user_id"), ("guestName", "guest_name"), ("items", "items"), ("mode", "mode"),
                          ("status", "status"), ("paid", "paid"), ("created", "created")]),
    "reservations": ("reservations", [("id", "id"), ("userId", "user_id"), ("guestName", "guest_name"), ("date", "date"), ("time", "time"),
                                      ("people", "people"), ("status", "status")]),
    "reviews": ("reviews", [("id", "id"), ("userId", "user_id"), ("stars", "stars"), ("date", "date")]),
    "payments": ("payments", [("id", "id"), ("userId", "user_id"), ("amount", "amount"), ("date", "date")]),
    "adjustments": ("adjustments", [("id", "id"), ("userId", "user_id"), ("amount", "amount"), ("paid", "paid"), ("date", "date")]),
}
ORDER_BY = {"bookings": "check_in", "orders": "created DESC", "reservations": "date, time", "reviews": "date DESC, created_at DESC",
            "payments": "date DESC", "adjustments": "date"}
REQUIRED = {"bookings": ["id", "userId", "guestName", "roomId", "roomNo", "checkIn", "checkOut", "guests", "rate", "status"],
            "orders": ["id", "userId", "guestName", "items", "mode", "status"],
            "reservations": ["id", "userId", "guestName", "date", "time", "people", "status"],
            "reviews": ["id", "userId", "stars"], "payments": ["id", "userId", "amount"], "adjustments": ["id", "userId", "amount"]}


class RecordError(ValueError):
    pass


def _out(v, col):
    if isinstance(v, Decimal):
        f = float(v); return int(f) if f.is_integer() and col == "rate" else f
    if isinstance(v, datetime):
        return v.isoformat().replace("+00:00", "Z")
    if isinstance(v, date):
        return v.isoformat()
    return v


def from_row(coll, row):
    _, cols = TABLES[coll]
    rec = dict(row.get("data") or {})
    for field, col in cols:
        rec[field] = _out(row[col], col)
    if coll == "orders" and "total" in row:
        rec.setdefault("total", _out(row["total"], "total"))
    return rec


def to_columns(coll, rec):
    _, cols = TABLES[coll]
    missing = [f for f in REQUIRED[coll] if rec.get(f) in (None, "")]
    if missing:
        raise RecordError(f"{coll[:-1]} is missing {', '.join(missing)}")
    vals, data = {}, {}
    known = {f for f, _ in cols}
    for field, col in cols:
        if field in rec and rec[field] is not None:
            v = rec[field]
            vals[col] = Jsonb(v) if col == "items" else v
    for k, v in rec.items():
        if k not in known and k != "password":
            data[k] = v
    vals["data"] = Jsonb(data)
    return vals


def upsert(conn, coll, rec, extra=None):
    table, _ = TABLES[coll]
    vals = to_columns(coll, rec)
    if extra:
        vals.update(extra)
    cols = list(vals)
    sets = ", ".join(f"{c}=excluded.{c}" for c in cols if c != "id")
    if coll in ("bookings", "orders", "reservations"):
        sets += ", updated_at=now()"
    row = conn.execute(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(['%s'] * len(cols))}) "
                       f"ON CONFLICT (id) DO UPDATE SET {sets} RETURNING *", [vals[c] for c in cols]).fetchone()
    return from_row(coll, row)


def get(conn, coll, rid, lock=False):
    table, _ = TABLES[coll]
    row = conn.execute(f"SELECT * FROM {table} WHERE id=%s" + (" FOR UPDATE" if lock else ""), (rid,)).fetchone()
    return from_row(coll, row) if row else None


def list_all(conn, coll, user_id=None, limit=None):
    table, _ = TABLES[coll]
    q, args = f"SELECT * FROM {table}", []
    if user_id is not None:
        q += " WHERE user_id=%s"; args.append(user_id)
    q += f" ORDER BY {ORDER_BY[coll]}"
    if limit:
        q += f" LIMIT {int(limit)}"
    return [from_row(coll, r) for r in conn.execute(q, args).fetchall()]


def delete(conn, coll, rid):
    table, _ = TABLES[coll]
    conn.execute(f"DELETE FROM {table} WHERE id=%s", (rid,))
