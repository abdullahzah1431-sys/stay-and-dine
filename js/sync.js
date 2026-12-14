/* Stay&Dine — server sync.
   Connects the front end to the Flask backend (backend/app.py):
     • finds the backend (same origin first, then the URL saved in the staff console),
     • loads the hotel + restaurant data the signed-in person may see (GET /api/state, filtered by the server),
     • guests change data only through the dedicated endpoints (Sync.api, used by js/store.js),
     • staff console edits are pushed as record-level changes (PUT /api/state), checked by the server against the role,
     • polls so staff and guests see each other's changes.
   Per-browser state (session, cart, chat, drafts) never leaves the browser. The login session is an httpOnly cookie
   set by the server; this file never sees a password or token.
   If no backend answers, nothing changes: the app keeps working on localStorage exactly as before. */
(function () {
  const LOCAL = new Set(["session", "cart", "chat", "draft", "resDraft", "checkout", "notifSeen", "chatConv"]);
  const DERIVED = new Set(["v", "history", "sales", "favorites"]);                    // computed by the server, never pushed
  const RECORDS = new Set(["bookings", "orders", "reservations", "reviews", "payments", "adjustments", "users", "audit"]);  // rows: pushed as diffs
  const Sync = window.Sync = { base: "", online: false, version: 0, status: "offline (localStorage only)" };
  const sent = {};                       // collection -> JSON last known to be on the server
  let applying = false, timer = null, pushing = false, deferredRender = false;

  const sameOrigin = () => Sync.base === location.origin;
  const withTimeout = (url, opts = {}, ms = 1500) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, { credentials: sameOrigin() ? "same-origin" : "include", ...opts, signal: c.signal }).finally(() => clearTimeout(t)); };
  const local = () => { const o = {}, d = Store.db; Object.keys(d).forEach(k => { if (!LOCAL.has(k) && !DERIVED.has(k)) o[k] = d[k]; }); return o; };
  const isStaff = () => { const u = Store.user(); return !!(u && u.role === "admin"); };
  const toast = (m, k = "bad") => { try { window.UI && UI.toast(UI.esc ? UI.esc(m) : m, k); } catch (e) { console.warn(m); } };

  /** Call a backend endpoint. Resolves with the JSON body; rejects with an Error carrying the server's message. */
  Sync.api = async (method, path, body) => {
    if (!Sync.online) throw new Error("The hotel server can't be reached right now. Please try again in a moment.");
    let r;
    try { r = await withTimeout(Sync.base + path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }, 15000); }
    catch (e) { throw new Error("The hotel server didn't respond. Check your connection and try again."); }
    let j = {}; try { j = await r.json(); } catch (e) { /* empty body */ }
    if (!r.ok) { const err = new Error(j.error || "Something went wrong (" + r.status + ")."); err.status = r.status; throw err; }
    return j;
  };

  // The page's own server gets 12 s: on Vercel the first request after a quiet spell wakes the function and the
  // free Neon database (several seconds). Other addresses keep the short check so a missing local server costs nothing.
  async function probe(base) {
    const ms = base === location.origin ? 12000 : 1500;
    try { const r = await withTimeout(base + "/api/health", { credentials: "omit" }, ms); if (!r.ok) return null; const j = await r.json(); return j && j.ok ? base : null; } catch (e) { return null; }
  }
  async function detect() {
    const cands = [];
    if (location.protocol.startsWith("http")) cands.push(location.origin);
    const saved = (Store.db.settings.ai.baseUrl || "").replace(/\/$/, ""); if (saved && !cands.includes(saved)) cands.push(saved);
    if (!cands.includes("http://localhost:5000")) cands.push("http://localhost:5000");
    // a deployed (https) page can never reach an http:// server (mixed content), so don't probe one and log errors
    if (location.protocol === "https:") for (let i = cands.length - 1; i >= 0; i--) if (cands[i].startsWith("http:")) cands.splice(i, 1);
    const hits = await Promise.all(cands.map(probe));
    return hits.find(Boolean) || "";
  }

  // record-level diff of a collection against what the server last sent
  function diff(k, cur) {
    const before = sent[k] ? JSON.parse(sent[k]) : [];
    const old = new Map(before.map(x => [x.id, JSON.stringify(x)]));
    const upsert = cur.filter(x => x && x.id && old.get(x.id) !== JSON.stringify(x));
    const ids = new Set(cur.map(x => x && x.id));
    const del = k === "audit" ? [] : before.filter(x => !ids.has(x.id)).map(x => x.id);   // the audit log is append-only
    return upsert.length || del.length ? { upsert, delete: del } : null;
  }

  async function pushNow() {
    if (!Sync.online || pushing) return;
    if (!isStaff()) return;                                     // guests write through the dedicated endpoints only
    const cur = local(), changes = {}, snap = {};
    Object.keys(cur).forEach(k => {
      const s = JSON.stringify(cur[k]); if (s === sent[k]) return;
      if (RECORDS.has(k) && Array.isArray(cur[k])) { const d = diff(k, cur[k]); if (d) changes[k] = d; }
      else changes[k] = { value: cur[k] };
      snap[k] = s;
    });
    if (!Object.keys(changes).length) { Object.assign(sent, snap); return; }
    pushing = true;
    try {
      const r = await withTimeout(Sync.base + "/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes }) }, 10000);
      if (r.status >= 400 && r.status < 500) {
        // the server refused (role, validation or a booking conflict): show why and go back to the server's data
        let j = {}; try { j = await r.json(); } catch (e) { }
        toast(j.error || "That change wasn't saved.");
        pushing = false; await tick(true); return;
      }
      if (!r.ok) throw new Error("HTTP " + r.status);
      Object.assign(sent, snap);
      Sync.version = -1;                                        // pull the canonical records (server-set totals, audit names)
      Sync.status = "synced";
    } catch (e) { console.warn("[Stay&Dine] sync push failed, will retry:", e.message); Sync.status = "retrying"; schedule(3000); }
    finally { pushing = false; }
  }
  function schedule(ms = 350) { clearTimeout(timer); timer = setTimeout(() => { timer = null; pushNow(); }, ms); }

  const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest("#main"); };
  function rerender() {
    if (!window.App || !App.route) return;
    if (document.querySelector(".modal") || typing()) { deferredRender = true; return; }   // never wipe a form the person is filling in
    deferredRender = false; try { App.route(); } catch (e) { console.error(e); }
  }

  function apply(state, me) {
    const changedKeys = [];
    applying = true;
    Object.keys(state).forEach(k => { if (LOCAL.has(k)) return; const s = JSON.stringify(state[k]); if (s !== sent[k] || s !== JSON.stringify(Store.db[k])) { Store.db[k] = state[k]; changedKeys.push(k); } sent[k] = s; });
    // the server decides who is signed in (the cookie); keep the browser's notion in step with it
    const sid = me ? me.id : null;
    if (Store.db.session !== sid) { Store.db.session = sid; changedKeys.push("session"); }
    if (changedKeys.includes("catalog")) Store.applyCatalog();
    if (changedKeys.includes("settings") && window.Config) Config.apply();
    try { localStorage.setItem("staydine_db_v2", JSON.stringify(Store.db)); } catch (e) { }
    applying = false;
    return changedKeys;
  }

  async function pull(initial) {
    const r = await withTimeout(Sync.base + "/api/state", {}, initial ? 12000 : 8000);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const { version, state, me } = await r.json();
    Sync.version = version;
    return { state, version, me };
  }

  /** Reload everything this person may see (after login, logout or a write). */
  Sync.refresh = async () => { const { state, me } = await pull(false); return apply(state, me); };

  async function tick(force) {
    if (!Sync.online) return;
    try {
      if (timer && force !== true) { clearTimeout(timer); timer = null; await pushNow(); }    // our own changes go first
      if (pushing && force !== true) return;
      const v = force === true ? { version: -2 } : await (await withTimeout(Sync.base + "/api/state/version", {}, 3000)).json();
      if (v.version !== Sync.version) {
        const { state, me } = await pull(false);
        if (apply(state, me).length) rerender();
      } else if (deferredRender) rerender();
      Sync.status = "synced";
    } catch (e) { Sync.status = "retrying"; }
  }

  let tries = 0, late = false;        // late: the page has already been drawn from localStorage, so redraw once connected
  async function init() {
    Sync.base = await detect();
    if (!Sync.base) {
      // served over http(s)? the server may just be waking up: look again a few times before settling on localStorage
      if (location.protocol.startsWith("http") && ++tries < 4) { late = true; setTimeout(init, 4000); return; }
      console.info("[Stay&Dine] no backend found, running on localStorage"); return;
    }
    try {
      const { state, me } = await pull(true);
      Sync.online = true;
      apply(state, me);
      if (window.Config) Config.apply();
      Sync.status = "synced";
      console.info("[Stay&Dine] connected to backend at", Sync.base);
      if (late) rerender();
    } catch (e) { Sync.online = false; console.warn("[Stay&Dine] backend found but sync failed, using localStorage:", e.message); return; }
    Store.subscribe(() => { if (!applying) schedule(); });
    setInterval(tick, 3000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
    window.addEventListener("pagehide", () => { if (timer) { clearTimeout(timer); timer = null; pushNow(); } });
  }

  // wrap Config.apply so the AI layer always talks to the server we actually connected to
  if (window.Config) { const orig = Config.apply.bind(Config); Config.apply = () => { orig(); if (Sync.online) { API.BASE = Sync.base; API.USE_BACKEND = true; } }; }

  // the page waits at most 3 s for the server; if it is still waking up, the page shows and switches over when it answers
  window.SD_READY = Promise.race([init().catch(e => console.warn("[Stay&Dine] sync init error:", e)), new Promise(r => setTimeout(() => { late = true; r(); }, 3000))]);
})();
