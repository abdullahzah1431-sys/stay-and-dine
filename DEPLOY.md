# How to put Stay&Dine online (free, no coding)

This guide takes you from the zip file to a live website with its own address, such as `https://stay-and-dine.vercel.app`. Everything happens in your web browser by clicking and copy-pasting. You don't install anything or type any commands.

**Time:** about 30–45 minutes the first time.
**Cost:** free. None of the four websites below ask for a credit card on the free plans used here.

| Website | What it does for you | Plan to choose |
|---|---|---|
| **GitHub** (github.com) | Keeps your project files online | Free |
| **Vercel** (vercel.com) | Turns those files into a live website | Hobby (free) |
| **Neon** (opened from inside Vercel) | The database that remembers bookings, guests, orders and settings | Free |
| **Google AI Studio** (aistudio.google.com) | Gives the chatbot its AI "brain" | Free API key |

Tip: open a notes file and paste each password and key into it as you go.

---

## Step 1: Unzip the project

1. Find **Stay_Dine_final.zip** on your computer.
2. Unzip it. On Windows, right-click it and choose **Extract All**. On a Mac, double-click it.
3. Open the new folder. Inside you should see `index.html`, `vercel.json`, `index.py`, `requirements.txt` and the folders `assets`, `backend`, `css` and `js`. If you see just one folder instead, open it. That inner folder is the one you'll use.

---

## Step 2: Put the files on GitHub

1. Go to **github.com**, click **Sign up**, create a free account and confirm your email. (If you already have an account, sign in.)
2. Click the **+** at the top right, then **New repository**.
3. In **Repository name**, type `stay-and-dine`. Select **Private**, leave everything else as it is, and click **Create repository**.
4. On the next page, find the line *"…or **uploading an existing file**"* and click **uploading an existing file**.
5. Open your unzipped project folder. Select **everything inside it** (Ctrl+A on Windows, Cmd+A on a Mac) and drag it onto the GitHub page.
   - Drag what's *inside* the folder, not the folder itself.
   - GitHub takes at most 100 files at a time. If it says there are too many, upload in two rounds:
     - Round 1: drag `backend`, `index.html`, `index.py`, `requirements.txt` and `vercel.json`, then click **Commit changes**.
     - Round 2: click **Add file → Upload files**, drag `assets`, `css` and `js`, then click **Commit changes**.
6. When every file has finished uploading, click the green **Commit changes** button.
7. Check that the repository page lists `assets`, `backend`, `css`, `js`, `index.html`, `index.py`, `requirements.txt` and `vercel.json`.

---

## Step 3: Get the free chatbot key (Google Gemini)

1. Go to **aistudio.google.com/apikey** and sign in with a Google (Gmail) account.
2. Click **Get API key**, then **Create API key**. If it asks you to choose a project, accept the one it suggests or let it create a new one.
3. Click **Copy** and paste the key into your notes. It's a long line of letters and numbers.

The free key has a daily limit on chatbot messages, which is plenty for testing and a presentation. If the limit is reached, the chatbot keeps working with simpler built-in answers.

Keep this key private. Don't put it in any file, email or screenshot.

---

## Step 4: Create the website on Vercel

1. Go to **vercel.com** and click **Sign Up**. Choose **Hobby**, type your name, and click **Continue with GitHub**. Allow access when asked.
2. On your Vercel dashboard, click **Add New… → Project**.
3. Find **stay-and-dine** in the list and click **Import**. If it isn't listed, click **Adjust GitHub App Permissions**, give access to `stay-and-dine`, then come back.
4. Leave **Framework Preset**, **Root Directory** and **Build and Output Settings** as they are.
5. Open **Environment Variables**. These are your website's private settings. For each row below, type the **Key** on the left and the **Value** on the right, then click **Add**:

| Key | Value |
|---|---|
| `SECRET_KEY` | A long random password, at least 40 letters and numbers. Make one up or use any password generator. You'll never need to type it again. |
| `SEED_DEMO_DATA` | `true`. This fills the new database with the sample guests, staff, bookings, orders and reviews, so the site isn't empty for your presentation and the demo login buttons work. |
| `GEMINI_API_KEY` | The key you copied in Step 3 |
| `ADMIN_EMAIL` | Optional: the email for your own manager login, for example `you@gmail.com` |
| `ADMIN_PASSWORD` | Optional: a password of at least 10 characters for that login. Write it down. |

6. Click **Deploy** and wait about a minute. It's normal for the site to show an error at this point, because it doesn't have a database yet. Click **Continue to Dashboard**.

---

## Step 5: Add the free database (Neon)

1. In your Vercel project, click the **Storage** tab.
2. Click **Create Database** (or **Browse Marketplace**), choose **Neon**, and click **Continue**.
3. Choose the **Free** plan and a region near you. Click **Continue / Create**. If Neon asks you to sign up, click **Continue with Vercel**.
4. When it asks which project to connect, choose **stay-and-dine**. Leave **Production**, **Preview** and **Development** all ticked, and click **Connect**.

Vercel fills in the database settings for you. There's nothing to copy.

---

## Step 6: Restart the website

1. Click the **Deployments** tab.
2. Next to the top deployment, click **⋯** (three dots), then **Redeploy**, then **Redeploy** again.
3. Wait until it says **Ready** (about a minute).

Redeploy like this whenever you change an Environment Variable. The website only reads them when it starts up.

---

## Step 7: Check everything works

Your website address is on the project's main page under **Domains**, for example `stay-and-dine.vercel.app`.

1. **Health check:** open `https://YOUR-ADDRESS/api/health`. You'll see one line of text. Check that:
   - it contains `"ok": true`
   - it contains `"db": "postgres"`, which means the database is connected
   - it contains `"chat_engine": "gemini"`, which means the AI chatbot key works
2. **Website:** open `https://YOUR-ADDRESS/`. It should look exactly like the version on your computer.
3. **Admin portal:** click **Log in** and sign in as the demo manager, `admin@stayanddine.com` with password `admin123`, or with your own `ADMIN_EMAIL` and `ADMIN_PASSWORD` from Step 4. The demo guest is `sara@example.com` with password `guest123`.
4. **Booking:** in a private/incognito window, create a guest account and book a room. Then check that the booking appears in the admin portal.
5. **Chatbot:** click the round chat button at the bottom right. Ask *"What time is check-out?"* and *"Do you have a room for 2 guests next weekend?"*

If all five work, you're live. 🎉

---

## If something goes wrong

| What you see | What to do |
|---|---|
| `/api/health` doesn't show `"db": "postgres"` | Repeat Step 5 and make sure you chose the stay-and-dine project. Then do Step 6. |
| "Internal Server Error" | In Vercel, open **Logs**. The red lines tell you what's missing, often a forgotten `SECRET_KEY`. Add it, then do Step 6. |
| The admin login fails | Try the demo login, `admin@stayanddine.com` / `admin123`. If you set your own login, check the spelling of `ADMIN_EMAIL` and `ADMIN_PASSWORD` under **Settings → Environment Variables** (the password needs at least 10 characters), then do Step 6. |
| The site is empty (no sample bookings) | `SEED_DEMO_DATA` only fills an empty database the first time. Check it's set to `true`, then do Step 6. |
| The chatbot gives only simple answers | The Gemini key is missing or mistyped, or today's free limit has been used up. Check Step 3 and the `GEMINI_API_KEY` row, then do Step 6. |
| On your computer, the staff console says "built-in demo model", or bookings vanish | `backend/.env` has a mistake, usually a doubled name such as `DATABASE_URL=DATABASE_URL=...`. Fix the line, save, stop the site (Ctrl+C) and start it again. |
| The deployment shows "Error" | Click it and read the last red lines. Usually a file was missed in Step 2. Check the repository has all eight items. |

## Changing something later

On github.com, open your repository, click the file, click the ✏️ pencil, make your change and click **Commit changes**. Vercel updates the website by itself within a minute or two.

## Tips for your presentation

- Guests pay their bill at the front desk. Online payment is switched off, because there's no real payment provider. Staff mark bills as paid in the admin portal.
- Put the guest website and the admin portal side by side in two windows. A booking made as a guest shows up in the admin portal within a few seconds.
- After a quiet spell, the site can take 2–3 seconds to wake up. Open it once a few minutes before you present.
- Close browser tabs of the site you aren't using. Every open tab checks for updates every few seconds, and that counts toward Vercel's free monthly allowance.
- The demo passwords (`admin123` and so on) are public, so anyone who knows them can log in to your live site. That's fine for a class demo. If you keep the site online afterwards, change the manager password in the admin portal.
- You can choose a nicer free address under **Settings → Domains**, such as `something.vercel.app`.

---

# Running it on your own computer (VS Code)

This is the same thing you did before with localhost. Do Steps 3–5 above first, because your computer uses the same free database and chatbot key as the website.

### One-time setup

1. **Python.** If you ran the project before, you already have it. If not, download Python 3.12 from **python.org → Downloads**. On Windows, tick **"Add python.exe to PATH"** on the first installer screen.
2. **Open the project.** In VS Code, click **File → Open Folder…** and choose the unzipped project folder (the one with `index.html` in it).
3. **Open a terminal.** Click **Terminal → New Terminal**. A panel opens at the bottom.
4. **Install what the project needs.** Copy these lines into the terminal one at a time, pressing Enter after each:

   **Windows**
   ```
   cd backend
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```
   **Mac**
   ```
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
   The install takes a minute or two. Warnings in yellow are fine.

5. **Add your private settings.**
   - In VS Code's file list on the left, open the `backend` folder.
   - Right-click `.env.example`, choose **Copy**, then right-click the `backend` folder and choose **Paste**. Rename the copy to exactly `.env`.
   - Open `.env` and type each value straight after its `=` sign. Don't add spaces or quotes, and don't repeat the name. For example:
     - ✅ `DATABASE_URL=postgresql://neondb_owner:...`
     - ❌ `DATABASE_URL=DATABASE_URL=postgresql://...`. This is a common copy-paste slip, and the site then can't reach the database.
     - `DATABASE_URL`: in Vercel, open your project, then **Settings → Environment Variables**. Find `DATABASE_URL`, click the 👁 eye icon, and copy only the value (it starts with `postgresql://`).
     - `SECRET_KEY`, `SEED_DEMO_DATA`, `GEMINI_API_KEY` (and `ADMIN_EMAIL` / `ADMIN_PASSWORD` if you used them): the same values you entered in Vercel in Step 4.
     - `COOKIE_SECURE`: set it to `0` on your computer. Logging in on `http://localhost` needs this.
   - Save the file (Ctrl+S, or Cmd+S on a Mac).

   `.env` stays on your computer only. Never upload it to GitHub.

### Every time you want to run it

1. Open the project folder in VS Code, then click **Terminal → New Terminal**.
2. Type these lines, pressing Enter after each:

   **Windows**
   ```
   cd backend
   .venv\Scripts\activate
   python app.py
   ```
   **Mac**
   ```
   cd backend
   source .venv/bin/activate
   python app.py
   ```
3. When the terminal says `Stay&Dine running on http://localhost:5000`, open **http://localhost:5000** in your browser. Use this address, not the `index.html` file directly.
4. To stop the site, click in the terminal and press **Ctrl+C**.

**If the terminal complains (Windows):**
- *"running scripts is disabled on this system"*: type `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, press Enter, type `Y`, press Enter, then repeat the `.venv\Scripts\activate` line.
- *"python is not recognized"*: reinstall Python and tick **"Add python.exe to PATH"**, then close VS Code and open it again.
- *"Address already in use"*: an older copy is still running. Close the other terminal, or restart VS Code.

Your computer and the live website share the same database. A booking you make on localhost also appears on the live site, which is handy for a demo.

---

_Technical details for developers or examiners are in DEPLOY_TECHNICAL.md._
