# Stay&Dine backend

Flask server that (1) serves your front end, (2) answers the six AI endpoints the front end already calls, (3) powers the chatbot, and (4) stores all hotel + restaurant data in Postgres (when DATABASE_URL is set, e.g. on Vercel) or SQLite (local) so it survives refreshes and is shared between guest and staff browsers.

## Run it

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows      (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python app.py                     # models are pre-trained in models/ (retrain: python -m ml.train)
```
Open **http://localhost:5000** (not the HTML file directly). The staff console badge reads "Flask models" when the connection is live.

Optional: add a **free** `GEMINI_API_KEY` (from https://aistudio.google.com/apikey) to `.env` so the chatbot uses Google Gemini, or a paid `ANTHROPIC_API_KEY` for Claude. Without a key it runs on the offline ML engine.

Demo logins are unchanged: `sara@example.com / guest123`, `admin@stayanddine.com / admin123`.

## What each AI module is

| Endpoint | Method | What runs |
|---|---|---|
| `POST /chat` | `{message, conversation_id}` | Gemini (free) or Claude with live-data tools and server-side validation, or an offline TF-IDF intent classifier + entity extraction. Staff knowledge-base answers always win. The guest is taken from the login session. |
| `POST /predict-sentiment` | `{review}` | TF-IDF (1–2 grams) + logistic regression |
| `POST /predict-price` | `{room_type, date, occupancy?}` | Ridge regression on log(price/base); each coefficient is a readable pricing factor |
| `POST /predict-cancellation` | booking object | Logistic regression |
| `GET /recommend?guest_id=&hour=` | | Content scoring + item-item collaborative filtering on real order history |
| `GET /forecast-food` | | Per-dish trend regression with a weekend uplift learned from the data, 80% interval |
| `GET /api/models` | | Training metrics (use these numbers in your report) |
| `GET /api/health` | | Status and which chat engine is active |
| `GET/PUT /api/state` | | Shared data store used by `js/sync.js` |

### Chatbot design
The LLM is Google Gemini (free tier: `GEMINI_API_KEY`, default model `gemini-3.5-flash-lite` with `gemini-3.1-flash-lite` as backup, called over plain HTTPS with no SDK) or Claude (`ANTHROPIC_API_KEY`, `anthropic` is imported only when Claude is used). `CHAT_PROVIDER` picks one when both keys are set. With no key, or if the LLM call fails (quota, network), the offline engine answers, so the chatbot never goes down.

- **Grounded in live data.** The LLM can call read-only tools: `check_availability` (free rooms per type for a date range, from `bookings.availability`, the same function the booking endpoint uses, with staff price overrides) and `get_my_bookings` (the signed-in guest only). It finishes with a fixed `respond` tool. The server then checks every dish and room id, caps quantities, blocks sold-out dishes, re-checks availability before showing a room card, rejects past or invalid dates, and only allows room service during an active stay.
- **Identity:** `/chat` uses `auth.current_user()`; a `guest_id` in the request body is ignored.
- **Context:** conversations are stored in `chat_conversations` / `chat_messages`. The browser sends `conversation_id`; history and the stay details mentioned so far (dates, guests) come from the database. Storage is best-effort: if it fails, the chat still answers.
- **Booking hand-off:** when the bot finds free rooms for dates, the Book button opens the booking form with those dates filled in.
- **Admin review (staff with the `ai` section):** `GET /api/admin/chat/conversations?limit=&offset=&user_id=`, `GET` / `DELETE /api/admin/chat/conversations/<id>`.
- Code: `chat.py` (engines), `chat_data.py` (all data access), `chat_dates.py` (understanding dates like "next Friday for 3 nights").
- Privacy: on Gemini's free tier Google may use prompts to improve its products, and the prompt includes the signed-in guest's name and bill. Use a paid tier for real guests.

### Using real data
Sentiment, pricing and cancellation models are trained on **synthetic data** generated in `ml/train.py`. Say so in your report. For sentiment you can retrain on a real review dataset with no code changes:

```bash
python -m ml.train --reviews reviews.csv     # columns: text,label  (Positive/Negative or 1/0)
```
The intent-classifier accuracy in `metrics.json` is inflated, because the test split reuses the same templates as training.

## How the backend connects to the front end
New `js/sync.js` finds the server, loads shared data before the first paint, pushes each changed collection, and polls every 3 s so a staff change appears in a guest's browser. Session, cart, chat history and drafts stay per browser. If no server is found, the app falls back to localStorage as before. Other front-end edits are small: `config.js` now applies price floor/ceiling and risk thresholds to backend answers too, `api.js` has a 25 s timeout for chat, `chatbot.js` sends recent history.

## Known limitations (be upfront about these in the viva)
- **Not production-secure.** Login is still checked in the browser against data in the shared store, so passwords are stored in plain text and any client can read `/api/state`. Fine for a course demo; before real use move auth to the server (hashed passwords, tokens) and split `/api/state` into per-entity endpoints with permission checks.
- Sync is last-write-wins per collection. Two people editing the same collection within about 3 s can overwrite each other.
- The Claude path was tested with a mocked client, not a live key. Check it once with your own key.

## Tests
`python -m pytest tests` (12 tests: model sanity, validation, state sharing, chat flows, backend source not exposed, and numpy-only models matching scikit-learn).

## Deploying
See `../DEPLOY.md` for Vercel. The server runs the models with numpy only (`ml/portable.py` reads `models/portable.json`), so scikit-learn is only needed to retrain.
