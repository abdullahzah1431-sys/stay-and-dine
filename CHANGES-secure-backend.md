# Modified files: secure backend thread (2026-12-08)

Base: the Vercel thread's tree (Stay_Dine_vercel_ready.zip). No styling, layout or markup was changed.

## New (backend/)
- db.py: Postgres connection, schema (tables + exclusion constraint), automatic first-start setup, SEED_DEMO_DATA demo accounts/data (hashed passwords)
- auth.py: hashed passwords, signed session cookie, current_user, require_login / require_staff, audit
- records.py: maps front-end records to table rows
- bookings.py: availability, unit assignment, create/update/cancel/check-in/check-out
- orders.py: server-priced orders with stock draw-down, reservations, reviews
- billing.py: bill, payment, promo codes
- state.py: per-user filtered state, staff record-level writes checked per role
- api.py: the /api endpoints
- data/seed.json: the front end's own catalogue/config (and the demo data, used only with --demo)
- tests/test_secure_backend.py: 20 tests (auth, RBAC, overbooking incl. concurrent, orders, bill)
- SECURE_BACKEND.md, .env.example (rewritten)

## Changed
- backend/app.py: registers the API, per-request DB connection, security headers, auto-setup, clear config errors on /api/health; old open /api/state routes removed
- backend/storage.py: now a read-only Postgres view for the AI services (snapshot(), version(), engine())
- backend/tests/test_api.py: old SQLite state test replaced by "anonymous cannot write state"
- js/sync.js: loads per-user state, guests never push, staff push record-level diffs, server errors shown with the existing toast, Sync.api helper
- Guest "Pay now" shows "please settle your bill at the front desk" (user decision); staff record payments in the portal. ALLOW_ONLINE_PAYMENT=0 by default.
- js/store.js: guest actions (login, register, logout, book, cancel, order, reserve, review, favourites, promo, pay) call the API when online; offline localStorage behaviour unchanged; demo reset/restore blocked on the live database
- js/ui.js: login/register form awaits the server (1 line + async)
- js/pages.js, js/menu.js: booking, order, reservation, review, promo, pay and cancel handlers await the server and show its error in the existing error text / toast
- js/home.js: the "Guests say" testimonials block is only rendered when there is at least one 4-5 star review (a new database has none and the page crashed). Markup unchanged otherwise.
- backend/app.py: first-start setup also runs before /chat, /predict-*, /recommend, /forecast-* (fixes first-run failures on a brand-new database).
