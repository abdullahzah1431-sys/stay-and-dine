# Deploying Stay&Dine to Vercel: technical notes

_For click-by-click instructions, read DEPLOY.md. This file is for developers and examiners._

One Vercel project serves everything from one domain: the customer site and staff console (`index.html`, `css/`, `js/`, `assets/`), the API, and the chatbot, all through a single Python function (Flask). Because the site and API share an origin, no CORS setup is needed in production.

## What was changed for Vercel

| File | Why |
|---|---|
| `index.py` (new) | The entrypoint Vercel looks for. It imports the existing Flask `app` from `backend/app.py`. |
| `vercel.json` (new) | Gives the function 60 s (enough for chatbot calls) and keeps tests, `.env` files, SQLite files and training artifacts out of the bundle. |
| `requirements.txt` (new, root) | The runtime dependencies Vercel installs, with pinned versions. scikit-learn is not in it (see below). |
| `.python-version` (new) | Python 3.12, which is Vercel's default and the version the models were tested on. |
| `.gitignore`, `.vercelignore` (new) | Keep secrets, virtualenvs and local databases out of Git and out of deploys. |
| `backend/ml/portable.py` (new), `backend/ml/train.py`, `backend/services.py` | The models are trained ahead of time and shipped in `backend/models/portable.json`. The server runs them with numpy alone. scikit-learn and scipy add about 150 MB, which pushed the function past Vercel's size limit in a real `vercel build`. `tests/test_portable.py` checks that the numpy version gives the same answers as scikit-learn. Nothing trains at startup on Vercel. |
| `backend/app.py` | CORS is off on Vercel unless `CORS_ORIGINS` is set. `index.html`, CSS and JS are sent with `no-cache` so a new deploy shows up right away, and images and fonts are cached for a day. `/api/health` now reports which database is in use. |
| `backend/requirements.txt` | Local development: the runtime set plus scikit-learn (training) and pytest. |
| `js/sync.js` | One line: on an `https://` page it no longer tries to reach `http://localhost:5000`. Browsers block that request anyway, and the attempt logged a console error. Nothing visible changes. |

No HTML, CSS, layout or visual code was changed.

## Before you start

- A Vercel account (Hobby or Pro).
- The project in a Git repository (GitHub, GitLab or Bitbucket), or Node.js installed so you can use the Vercel CLI.
- Optional: an Anthropic API key, so the chatbot uses Claude. Without one, the offline ML chatbot answers.

## Step by step

### 1. Put the project in Git
From the project folder (the one with `index.html` and `vercel.json`):
```bash
git init
git add .
git commit -m "Stay&Dine, ready for Vercel"
```
Push it to a new private GitHub repository. `.gitignore` already keeps `.env` and local databases out.

### 2. Create the Vercel project
1. Go to vercel.com/new and import the repository.
2. Leave **Framework Preset** on what Vercel detects (Flask, or Other). Leave **Root Directory** as `./`.
3. Leave **Build Command** and **Output Directory** empty.
4. Don't deploy yet. Add the database first (step 3), or the first deploy will run without one.

### 3. Add a Postgres database (Neon)
1. In the Vercel project, open **Storage → Create Database → Neon** (Vercel Marketplace) and create a database in a region near your function region (default `iad1`, Washington D.C.).
2. Connect it to the project for **Production** and **Preview**.
3. Neon adds `DATABASE_URL` (the pooled connection, which is the one the app uses) plus `DATABASE_URL_UNPOOLED` and others. You don't need to copy anything.

Already have a Neon database? Add its **pooled** connection string yourself as `DATABASE_URL` (Project → Settings → Environment Variables). It looks like `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`.

The current code creates its tables on first use, so there's no separate migration step yet.

### 4. Set environment variables
Project → **Settings → Environment Variables**:

| Name | Required | Value |
|---|---|---|
| `DATABASE_URL` | yes | Added by the Neon integration (pooled URL) |
| `SECRET_KEY` | yes | Long random string; signs login sessions. Without it the API answers 503 with a plain-English message. |
| `SEED_DEMO_DATA` | no | `true` loads the prototype's sample guests/staff/bookings/orders/reviews into an empty database (demo logins work) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | no | First general manager, created automatically when none exists (password ≥ 10 chars) |
| `GEMINI_API_KEY` | no | Free Google Gemini key: the chatbot's LLM. Without it the offline engine answers. |
| `GEMINI_MODEL`, `CHAT_PROVIDER`, `CHAT_MODE` | no | Defaults: `gemini-3.5-flash-lite` (falls back to `gemini-3.1-flash-lite` if busy), `auto`, `auto` |
| `ALLOW_ONLINE_PAYMENT` | no | Default `0`: guests pay at the front desk (no payment gateway) |
| `COOKIE_SECURE`, `SESSION_DAYS` | no | Defaults `1` and `7`. Use `COOKIE_SECURE=0` only for plain-http local runs. |
| `ANTHROPIC_API_KEY` | no | Paid alternative to Gemini; also add `anthropic` to the root requirements.txt |
| `CORS_ORIGINS` | no | Only for a split front-end origin |

Schema creation, catalogue loading, demo data and the first manager all happen automatically on the first API request of each cold start (`db.ensure_ready()`, advisory-locked and idempotent). `python backend/db.py init` is optional.

### 5. Deploy
Click **Deploy** (or run `vercel deploy --prod` with the CLI). The build installs `requirements.txt` and takes about a minute.

### 6. Check the deployment
1. Open `https://<your-project>.vercel.app/api/health`. You should see `"ok": true` and `"db": "postgres"`. `chat_engine` is `claude` if you set a key, otherwise `offline-ml`.
2. Open `https://<your-project>.vercel.app/`. The site should look exactly as it does locally.
3. On the very first visit, your browser uploads the starting hotel data to the empty database. After that every visitor shares it.
4. Sign in to the staff console. The connection badge should read "Flask models".
5. Open the site in a second browser, change something in the console (for example a knowledge-base answer), and confirm the other browser shows it within a few seconds.
6. Ask the chatbot "What time is check-out?" and "Do you have a room for 2 guests?".

If something fails, look at **Project → Logs** (Runtime Logs).

### 7. Custom domain (optional)
Project → **Settings → Domains → Add**, then follow the DNS instructions. Nothing in the code needs changing: the front end always calls the domain it was loaded from.

## Local development (unchanged workflow)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py                                         # http://localhost:5000 (needs DATABASE_URL in backend/.env)
```
Copy `backend/.env.example` to `backend/.env` and fill in `DATABASE_URL` (Neon, or a local Postgres) and `SECRET_KEY`.

Retraining the models: `cd backend && python -m ml.train` rewrites `backend/models/` (including `portable.json`). Commit the result, then run `python -m pytest tests`.

## Good to know
- **Polling cost.** Each open browser tab checks `/api/state/version` every 3 seconds, which is one function call each time (about 1,200 an hour per tab). That's fine for a demo or a small hotel, but keep an eye on usage on the Hobby plan.
- **Cold starts.** The first request after a quiet period takes a second or two while the function starts. The models load from a 330 KB JSON file, so they add almost nothing to that.
- **Security, data model, admin API and chatbot:** see `CHANGES-secure-backend.md`, `CHANGES-admin-portal.md`, `CHANGES-chatbot.md` and `backend/SECURE_BACKEND.md`.

## What was tested (final merged build)
- `vercel build --prod` with the latest Vercel CLI succeeds. Dependencies are about 85 MB (anthropic, scikit-learn and scipy aren't in the runtime). Tests, `.env` files and training artifacts are excluded from the function.
- Backend tests pass on a fresh PostgreSQL 16 database: 64 with the dev requirements, and 61 (plus the scikit-learn parity file skipped) with only the runtime requirements.
- The app was served from a read-only copy as an unprivileged user, with `VERCEL=1`, on a brand-new database with `SEED_DEMO_DATA=true`. A headless Chromium run checked that:
  - the site connects and syncs
  - a new guest can register and book
  - the server refuses an overbooking once the room type is full ("fully booked for those dates")
  - the chatbot answers with live availability
  - the demo manager login works, and the guest's booking shows up in the admin portal
  - an anonymous write to `/api/state` gets 401, and a guest calling an admin API gets 403
- The local path (`python app.py` with `backend/.env` copied from `.env.example`) starts on http://localhost:5000, and login sets a non-Secure cookie that works over http.
- The front-end design files (`index.html`, `css/`, `assets/`) are byte-identical to the original upload.
- Not tested: a live deploy on a real Vercel/Neon account, and a live Gemini call. Both need the owner's accounts and key. Step 7 of DEPLOY.md is the check to run.
