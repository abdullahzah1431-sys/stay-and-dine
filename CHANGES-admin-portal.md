# Modified files: admin portal thread (2026-12-08)

Base: the secure-backend thread's tree (threads/secure-backend/Stay_Dine, 18:05 build). No styling, layout or markup
was changed; the one addition is a "Guest conversations" box in AI & integrations built from the console's existing
box/table/modal components. Patch form: admin-portal.patch (apply with `git apply` at the project root).

Design (chosen by the owner: "hybrid"): operations involving money, rooms or access go through dedicated, role-checked
server endpoints that write the audit log themselves; low-risk configuration keeps saving through PUT /api/state
(record-level, checked per role). With no backend reachable the console keeps its original localStorage behaviour.

## New
- backend/admin_api.py: /api/admin/* blueprint
  - DELETE /bookings/<id> (bookings): refuses stayed or paid bookings
  - POST /guests (guests): create a guest account, returns a one-time temporary password
  - POST /users/<id>/reset-password, POST /users/<id>/disabled (guests for guest accounts, staff for staff accounts)
  - POST /staff, PATCH /staff/<id>, DELETE /staff/<id> (staff): role must exist; can't lock out the last general manager or yourself; removal disables (keeps audit names)
  - POST /folios/<userId>/adjustments, DELETE /adjustments/<id> (billing): paid lines can't be removed; promo uses given back
  - POST /payments/<id>/refund (billing): capped at the amount still refundable, refunds of refunds refused
- backend/tests/test_admin_api.py: 9 tests (RBAC per role, booking lifecycle, clash refusal, state write lock, orders, guests, staff, folio/payment/refund)

## Changed (backend)
- backend/app.py: registers admin_api (2 lines)
- backend/state.py: payments and adjustments can no longer be written through PUT /api/state; bookings/orders/payments can't be deleted there
- backend/bookings.py: check-in/out record checkedInAt/checkedOutAt; check-out (and an edit from Checked in to Checked out) sends the room to housekeeping (Dirty, unassigned)
- backend/orders.py: status changes record <status>At timestamps for the kitchen board
- backend/billing.py: "City ledger" accepted as a payment method (the console offers it)

## Changed (staff console JS, logic only)
- js/admin/kit.js: K.live(), K.api(), K.apiSave() helpers; editors wait for the server and show its error in the form
- js/admin/ops.js: bookings (create, edit, delete, cancel, check-in, check-out), orders (create, status), reservations (create), guests (add, reset password, disable) call the server. Removed two hard-coded fake housekeeping names; auto-assign asks for real Housekeeping staff
- js/admin/finance.js: folio charges/discounts, line removal, promo, payment and refunds call the server
- js/admin/system.js: staff add/edit/remove call the server; removed staff hidden from the team list; Guest conversations box (list, view, delete) using the chatbot thread's /api/admin/chat/conversations endpoints
- js/dashboard.js: today's revenue no longer double-counts today's restaurant orders on the live database

## Dummy data
The seeded random history/sales are gone: the server computes the dashboard, reports and forecast series from real
bookings and orders (state.history / state.sales, secure-backend thread). Production starts with configuration only.

## Tested
- `cd backend && TEST_DATABASE_URL=postgresql://... python -m pytest tests`: 38 passed, 1 skipped (61 passed with the chatbot patch applied too)
- Real Chrome against a fresh Postgres database: all 19 console sections load without errors; click-through of create
  booking, check-in, folio charge, payment, refund, check-out (room turns Dirty), new order, order status, add guest,
  add staff, new reservation, promo save, and server-written audit entries: 13/13 pass. Conversations box: list, view, delete pass.
