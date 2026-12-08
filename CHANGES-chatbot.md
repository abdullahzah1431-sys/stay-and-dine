# Chatbot changes (Stay & Dine)

**This is built on the secure-backend tree** (`/mnt/project-files/threads/secure-backend/Stay_Dine/` as of 18:11 UTC, Postgres with server sign-in).
- Full merged project: `Stay_Dine/` and `Stay_Dine_chatbot.zip`.
- Diff against the secure-backend tree: `chatbot-on-secure-backend.patch`.
- Tests: `cd backend && TEST_DATABASE_URL=postgresql://... python -m pytest tests`. All 56 pass: 32 secure-backend tests plus 24 chatbot tests in `tests/test_chat.py`. They also pass on the first run against a brand-new database.

## Free LLM: Google Gemini (default)
- Set `GEMINI_API_KEY`. It's free from https://aistudio.google.com/apikey, and the free tier needs no card.
- Optional: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`, with `gemini-3.1-flash-lite` as an automatic backup; the full `gemini-3.5-flash` took 28-40 s per reply, too slow for chat) and `CHAT_PROVIDER` (`auto`, `gemini` or `claude`).
- Gemini is called over plain HTTPS with Python's standard library, so there's no new package. Claude stays optional. `anthropic` is imported only on the Claude path; if it isn't installed, the offline engine answers.
- With no key, or if the LLM fails (for example, the free quota runs out), the offline engine answers.
- `/api/health` reports `chat_engine` (`gemini`, `claude` or `offline-ml`) and `chat_model`.
- Privacy: on the free tier, Google may use prompts to improve its products. Prompts include the signed-in guest's name and bill. That's fine for a demo; real guests need a paid tier.

## What changed (relative to the secure-backend tree)

| File | Change |
|---|---|
| `backend/chat_data.py` (new) | All chatbot data access is in one place. Availability comes from `bookings.availability()`, the same function the booking endpoint uses. Hotel data comes from `storage.snapshot()`. Conversations are stored in the `chat_conversations` / `chat_messages` tables from `db.py`. |
| `backend/chat_dates.py` (new) | Reads stay dates and guest counts from messages, for example "Dec 24", "next Friday", "this weekend", "for 3 nights" or "4 people", and carries them across turns. |
| `backend/chat.py` | One tool loop serves both Gemini and Claude: `check_availability`, then `get_my_bookings`, then `respond`. The server checks availability again before showing a room card, rejects past or invalid dates, and validates every id. The offline engine uses the same live availability and the conversation memory. The guest comes from `auth.current_user()`, and the bill from `billing.bill()`; `guest_id` in the request is ignored. History comes from the database. Storage is best-effort: if it fails, the chat still answers. |
| `backend/app.py` | `/chat` passes `auth.current_user()`. New routes `GET /api/admin/chat/conversations`, `GET` and `DELETE /api/admin/chat/conversations/<id>` use `require_staff("ai")` and return JSON 401/403. Each delete is written to the audit log. Health and startup messages report the LLM provider. |
| `backend/state.py`, `js/sync.js` | `chatConv` is added to the per-browser keys. |
| `js/chatbot.js` | Logic only, no visual change. It sends and saves `conversation_id`. Reset starts a new conversation. When the bot finds free rooms for dates, **Book** opens the booking form with those dates filled in. |
| `backend/.env.example`, `backend/README.md` | Gemini settings and the chatbot design notes. |

## Verified
- All 56 backend tests pass against Postgres 16. The chatbot tests cover:
  - availability: overlaps, out-of-order rooms, cancellations, price overrides, bad dates
  - follow-up memory across turns
  - identity through a real login cookie, including a forged `guest_id`
  - conversation ownership
  - admin routes: 401 when signed out, 403 for guests, list/view/delete for the manager
  - the Claude and Gemini tool loops with mocked APIs, including Gemini's thought-signature echo, safety blocks and quota fallback
  - the chat still answering when the conversation store fails
- A headless Chrome run against the Postgres server: register a guest, ask "rooms this weekend for 2?", then "what about a suite?" (dates kept), then "check my bill" (answered from the session). Clicking Book opened the form with the chat's dates.
- Live test with the owner's free Gemini key (2026-12-08): suites this weekend, a follow-up for 3 nights and 4 guests, gym and breakfast, lava cakes, a table for 4, the bill when signed out, and an off-topic request. All answered from live data in about 1 to 15 s.

