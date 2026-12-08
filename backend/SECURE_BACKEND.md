# Secure backend: what changed and how to use it

## What it does
- **Real database.** All data lives in Postgres (Neon in production). Bookings, orders, reservations, reviews, payments, bill adjustments, staff/guest accounts, audit log and chatbot conversations are proper tables. Hotel configuration edited in the staff console (catalogue, settings, roles, rooms/units, tables, inventory, suppliers, promos, knowledge base, price overrides) is stored as JSON documents in a `documents` table.
- **Server-side login.** Passwords are hashed with scrypt. Login sets a signed, expiring, httpOnly cookie (`sd_session`). Every request re-checks the account, so disabling a user or changing a password ends their sessions. 8 failed logins in 15 minutes lock the email for 15 minutes.
- **Roles.** Guests can only see and change their own bookings, orders, reservations and bill. Staff permissions come from the same role -> section map the console's Staff & roles screen edits, now enforced on the server.
- **No double bookings.** Availability is checked before booking, and a Postgres exclusion constraint (`bookings_no_overlap`) makes it impossible for one room to hold two live bookings on the same night, even under concurrent requests.
- **Server-side prices.** Room rates and order totals are computed on the server; the browser cannot change them.
- **No terminal needed.** On the first request of a fresh deploy, the server creates the tables, loads the hotel catalogue and creates the first general manager from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## Environment variables
See `backend/.env.example`. Required: `DATABASE_URL`, `SECRET_KEY`, and (first deploy) `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

## API (all JSON, all under /api)
| Method | Path | Who |
|---|---|---|
| POST | /auth/register, /auth/login, /auth/logout | anyone |
| GET | /auth/me | anyone |
| POST | /auth/password | signed in |
| GET | /state, /state/version | anyone (filtered per user) |
| PUT | /state | staff (record-level, per-role) |
| GET | /availability?checkIn&checkOut&guests | anyone |
| POST | /bookings | signed in (staff may set guest/room/rate) |
| POST | /bookings/{id}/cancel | owner (Confirmed only) or staff |
| PATCH | /bookings/{id} | staff: bookings/housekeeping |
| POST | /bookings/{id}/check-in, /check-out | staff: bookings |
| POST | /orders ; PATCH /orders/{id} | signed in ; staff: orders |
| POST | /reservations ; /reservations/{id}/cancel | signed in |
| POST | /reviews | signed in |
| PUT | /favorites | signed in |
| GET | /bill ; POST /bill/pay ; POST /bill/promo | own bill, or staff with billing |

## Python interfaces for other modules
- `db.get_conn()` (transaction), `db.request_conn()` (per request), `db.doc(conn, key)`, `db.set_doc(conn, key, value)`, `db.ensure_ready()`.
- `auth.current_user()`, `auth.require_login`, `auth.require_staff(*sections)`, `auth.sections_for(user)`, `auth.audit(conn, action, detail)`.
- `bookings.availability(conn, check_in, check_out, guests=None)`, `free_units`, `assign_unit`, `create_booking`, `update_booking`, `cancel_booking`, `check_in`, `check_out`, `active_stay`.
- `orders.place_order`, `update_order`, `reserve`, `add_review`, `price_items`; `billing.bill`, `pay`, `apply_promo`.
- Console section names: dashboard, reports, bookings, housekeeping, guests, orders, reservations, menu, inventory, billing, pricing, promotions, forecasts, reviews, rooms, staff, settings, ai, audit. (The chatbot screen is "ai".)

## Demo data (SEED_DEMO_DATA)
With `SEED_DEMO_DATA=true`, the first start loads the prototype's sample guests, staff accounts, bookings, orders, reservations and reviews (passwords hashed), so the login page's demo buttons work: sara@example.com / guest123, admin@stayanddine.com / admin123, and the staff accounts (frontdesk@, chef@, restaurant@, housekeeping@, finance@, nightaudit@stayanddine.com) / staff123. It only loads into a database that has no bookings yet. Dashboard charts are computed from real bookings and orders, so they show the sample data's activity. `python backend/db.py init --demo` does the same from a terminal. Set it to false for a real hotel.

## Tests
`cd backend && TEST_DATABASE_URL=postgresql://... python -m pytest tests` (the test database is wiped).
