/* Stay&Dine — shared data store.
   One store for hotel + restaurant: users, bookings, orders, reservations, reviews, bill.
   Connected to the backend (js/sync.js), every guest action below calls its Flask endpoint and the server's answer is
   what the page shows; the server checks the session, prices, availability and permissions. Staff console screens keep
   editing this store and sync.js pushes their changes for the server to validate. With no backend reachable, the
   original localStorage behaviour is used unchanged. */
(function () {
  const { ROOMS, DISHES, INVENTORY, HOTEL, AMENITIES } = window.SD_DATA;
  const DEF_AMEN = JSON.parse(JSON.stringify(AMENITIES));
  const KEY = "staydine_db_v2";
  const VERSION = 3;
  // pristine catalogue, used for seeding and "reset demo data"
  const DEF = JSON.parse(JSON.stringify({ rooms: ROOMS, dishes: DISHES, hotel: HOTEL }));
  const UNITS = { "deluxe-king": 30, "twin-garden": 30, "ocean-king": 20, heritage: 20, "exec-suite": 12, "signature-suite": 6 };
  const ALL_SECTIONS = ["dashboard", "reports", "bookings", "housekeeping", "guests", "orders", "reservations", "menu", "inventory", "billing", "pricing", "promotions", "forecasts", "reviews", "rooms", "staff", "settings", "ai", "audit"];
  const ROLES = {
    "General manager": ALL_SECTIONS,
    "Front desk": ["dashboard", "bookings", "housekeeping", "guests", "reservations", "billing", "reviews"],
    "Restaurant manager": ["dashboard", "orders", "reservations", "menu", "inventory", "forecasts", "reviews", "promotions"],
    "Kitchen": ["orders", "inventory", "forecasts", "menu"],
    "Housekeeping": ["housekeeping"],
    "Finance": ["dashboard", "reports", "billing", "pricing", "promotions", "audit"]
  };
  const DAY = 864e5;

  // ---------- date helpers ----------
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const iso = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const nights = (a, b) => Math.max(1, Math.round((parse(b) - parse(a)) / DAY));
  const uid = p => p + Math.random().toString(36).slice(2, 8).toUpperCase();

  // ---------- deterministic pseudo-random for seed data ----------
  let seedN = 7;
  const rnd = () => { seedN = (seedN * 16807) % 2147483647; return (seedN - 1) / 2147483646; };
  const pick = a => a[Math.floor(rnd() * a.length)];

  function seed() {
    seedN = 7;
    const t = today();
    const users = [
      { id: "U1", name: "Sara Ahmed", email: "sara@example.com", password: "guest123", role: "guest", diet: "any", joined: iso(addDays(t, -400)) },
      { id: "A1", name: "Daniel Brooks", email: "admin@stayanddine.com", password: "admin123", role: "admin", title: "Hotel Manager" }
    ];
    const names = ["James Carter", "Mei Tanaka", "Omar Haddad", "Lucia Romero", "Ethan Walsh", "Priya Nair", "Noah Fischer", "Amara Okafor",
      "Hannah Lee", "Mateo Silva", "Grace Kim", "Yusuf Demir", "Chloe Martin", "Arjun Mehta", "Olivia Brown", "Liam Novak"];
    const bookings = [];
    // Sara: one current stay (checked in yesterday) so room service + combined bill demo works out of the box
    bookings.push({ id: "BK-7Q41", userId: "U1", guestName: "Sara Ahmed", roomId: "ocean-king", roomNo: "712", checkIn: iso(addDays(t, -1)), checkOut: iso(addDays(t, 2)),
      guests: 2, rate: 236, status: "Checked in", requests: "Late check-out if possible", created: iso(addDays(t, -21)), paid: false,
      risk: { level: "Low", p: 0.08 } });
    names.forEach((n, i) => {
      const room = pick(DEF.rooms);
      const startOff = Math.floor(rnd() * 26) - 6;
      const len = 1 + Math.floor(rnd() * 5);
      const lead = Math.floor(rnd() * 90);
      const reqs = rnd() > .6 ? pick(["Airport pickup", "High floor", "Extra pillows", "Anniversary setup", "Crib needed"]) : "";
      const status = startOff < 0 ? (startOff + len <= 0 ? "Checked out" : "Checked in") : "Confirmed";
      const b = { id: uid("BK-"), userId: "G" + i, guestName: n, roomId: room.id, roomNo: String(room.floor * 100 + 2 + i),
        checkIn: iso(addDays(t, startOff)), checkOut: iso(addDays(t, startOff + len)), guests: 1 + Math.floor(rnd() * room.guests),
        rate: Math.round(room.base * (0.9 + rnd() * 0.3)), status, requests: reqs, created: iso(addDays(t, startOff - lead)), paid: status === "Checked out", deposit: rnd() > .45 };
      bookings.push(b);
    });

    const orders = [];
    // Sara's restaurant activity during the stay, charged to the room
    orders.push({ id: "OR-2210", userId: "U1", guestName: "Sara Ahmed", items: [{ id: "latte", qty: 2 }, { id: "burrata", qty: 1 }], mode: "Room Service", roomNo: "712",
      chargeToRoom: true, status: "Delivered", created: new Date(t.getTime() - DAY + 9.5 * 36e5).toISOString(), paid: false });
    orders.push({ id: "OR-2234", userId: "U1", guestName: "Sara Ahmed", items: [{ id: "steak", qty: 1 }, { id: "tagliatelle", qty: 1 }, { id: "lava-cake", qty: 2 }], mode: "Dine-in", table: "T12",
      chargeToRoom: true, status: "Delivered", created: new Date(t.getTime() - DAY + 20 * 36e5).toISOString(), paid: false });
    const statuses = ["Received", "Preparing", "Preparing", "Ready", "Delivered", "Delivered", "Delivered"];
    for (let i = 0; i < 22; i++) {
      const k = 1 + Math.floor(rnd() * 3), items = [];
      for (let j = 0; j < k; j++) items.push({ id: pick(DEF.dishes).id, qty: 1 + Math.floor(rnd() * 2) });
      const hoursAgo = i < 7 ? rnd() * 2 : 2 + rnd() * 40;
      const mode = pick(["Dine-in", "Room Service", "Takeaway", "Dine-in"]);
      orders.push({ id: uid("OR-"), userId: "G" + (i % 16), guestName: names[i % 16], items, mode, roomNo: mode === "Room Service" ? String(200 + Math.floor(rnd() * 900)) : "",
        chargeToRoom: mode !== "Takeaway", status: i < 7 ? statuses[i % 4] : "Delivered", created: new Date(Date.now() - hoursAgo * 36e5).toISOString(), paid: i >= 7 });
    }

    const reservations = [
      { id: "RS-1180", userId: "U1", guestName: "Sara Ahmed", date: iso(t), time: "20:00", people: 2, notes: "Window table please", status: "Confirmed" }
    ];

    const reviewTexts = [
      ["Omar Haddad", 5, "Absolutely loved the ocean view room. Staff were friendly and the breakfast was amazing.", "Hotel"],
      ["Mei Tanaka", 5, "The truffle tagliatelle is the best pasta I have had in years. Excellent service at dinner.", "Restaurant"],
      ["James Carter", 2, "Room was clean but the air conditioning was noisy and check-in took far too long.", "Hotel"],
      ["Lucia Romero", 4, "Great location and a beautiful pool. Room service was quick and the burger was delicious.", "Restaurant"],
      ["Ethan Walsh", 1, "Very disappointed. Our booking was wrong and the front desk was rude about it.", "Hotel"],
      ["Priya Nair", 5, "The AI assistant booked our table and ordered dessert to the room in seconds. Smooth and impressive.", "Hotel"],
      ["Noah Fischer", 4, "Comfortable bed, spotless bathroom, lovely staff. Wi-Fi was a little slow in the evening.", "Hotel"],
      ["Amara Okafor", 5, "Perfect anniversary stay. They decorated the suite and the chocolate lava cake was heavenly.", "Hotel"],
      ["Hannah Lee", 3, "Food was good but the wait for our mains was long on a busy Saturday.", "Restaurant"],
      ["Mateo Silva", 5, "Excellent steak, cooked perfectly. Friendly waiter and great wine suggestions.", "Restaurant"],
      ["Grace Kim", 2, "The soup was cold and the salmon was overcooked. Expected better for the price.", "Restaurant"],
      ["Yusuf Demir", 4, "One bill for room and restaurant made checkout really easy. Would stay again.", "Hotel"]
    ];
    const reviews = reviewTexts.map(([name, stars, text, about], i) => ({
      id: "RV-" + (300 + i), userId: "G" + i, name, stars, text, about, date: iso(addDays(t, -i * 3 - 1)), sentiment: null
    }));

    // 30 days of history for admin charts
    const history = [];
    for (let i = 29; i >= 0; i--) {
      const d = addDays(t, -i), dow = d.getDay(), wk = (dow === 5 || dow === 6) ? 1 : 0;
      const occ = Math.min(0.97, 0.58 + wk * 0.18 + Math.sin(i / 4) * 0.06 + rnd() * 0.08);
      history.push({ date: iso(d), occupancy: +occ.toFixed(3), roomRevenue: Math.round(occ * 120 * 215), restRevenue: Math.round(3200 + wk * 1900 + rnd() * 1400) });
    }
    // 14 days of dish sales for the demand forecast
    const sales = {};
    DEF.dishes.forEach(d => {
      const base = (d.popular ? 26 : 12) + rnd() * 10;
      sales[d.id] = Array.from({ length: 14 }, (_, i) => { const dow = addDays(t, i - 14).getDay(); return Math.round(base * (dow === 5 || dow === 6 ? 1.35 : 1) * (0.85 + rnd() * 0.3)); });
    });

    return migrate({
      v: 2, users, session: null, cart: [], favorites: { U1: ["tagliatelle", "lava-cake"] },
      bookings, orders, reservations, reviews, history, sales,
      priceOverrides: {}, inventory: JSON.parse(JSON.stringify(INVENTORY)), chat: [], draft: null, notifications: []
    });
  }

  // ---------- v2 -> v3: everything the staff console manages ----------
  function buildUnits(r, start = 1) {
    const out = [];
    for (let k = start; k <= (r.units || 0); k++) out.push({ no: String(r.floor * 100 + k), roomId: r.id, floor: r.floor, hk: "Clean", assignee: "", note: "" });
    return out;
  }
  function migrate(d) {
    if (d.v >= VERSION) return d;
    seedN = 11;
    const t = today();
    d.catalog = d.catalog || {
      rooms: DEF.rooms.map(r => ({ ...r, units: UNITS[r.id] || 10, active: true })),
      dishes: DEF.dishes.map(x => ({ ...x, active: true, soldOut: false })),
      hotel: { ...DEF.hotel, lateCheckoutFee: 40, currency: "USD", cancellation: "Free cancellation up to 48 hours before arrival. After that, the first night is charged.", depositRequired: false },
      categories: ["Starters", "Main", "Desserts", "Drinks"]
    };
    d.catalog.amenities = d.catalog.amenities || JSON.parse(JSON.stringify(DEF_AMEN));
    // carry over AI prices applied before the upgrade
    d.settings = d.settings || {
      features: { chatbot: true, roomService: true, takeaway: true, reservations: true, reviews: true, onlineBooking: true },
      announcement: { on: false, text: "Pool terrace reopens this Friday with a new sunset menu." },
      ai: { backend: false, baseUrl: "http://localhost:5000", floor: 20, ceiling: 35, autoApply: false, highRisk: 50, mediumRisk: 25, negativeAlert: true, assistantName: "Stay&Dine concierge" },
      alerts: { newOrder: true, lowStock: true, highRisk: true, negativeReview: true, dirtyArrival: true },
      restaurant: { lunch: "12:00–14:30", dinner: "18:00–22:00", slotMinutes: 30, maxParty: 12 }
    };
    d.roles = d.roles || JSON.parse(JSON.stringify(ROLES));
    const admin = d.users.find(u => u.id === "A1"); if (admin) { admin.staffRole = admin.staffRole || "General manager"; admin.phone = admin.phone || "+1 (305) 555-0100"; admin.shift = "Day"; }
    [["S1", "Maya Lopez", "frontdesk@stayanddine.com", "Front desk", "Front Desk Supervisor", "Morning"],
     ["S2", "Marco Bellini", "chef@stayanddine.com", "Kitchen", "Head Chef", "Day"],
     ["S3", "Aisha Karim", "restaurant@stayanddine.com", "Restaurant manager", "Restaurant Manager", "Evening"],
     ["S4", "Rosa Delgado", "housekeeping@stayanddine.com", "Housekeeping", "Executive Housekeeper", "Morning"],
     ["S5", "Kevin Osei", "finance@stayanddine.com", "Finance", "Finance Controller", "Day"],
     ["S6", "Tom Reyes", "nightaudit@stayanddine.com", "Front desk", "Night Auditor", "Night"]].forEach(([id, name, email, staffRole, title, shift]) => {
      if (!d.users.some(u => u.email === email)) d.users.push({ id, name, email, password: "staff123", role: "admin", staffRole, title, shift, phone: "+1 (305) 555-01" + id.slice(1).padStart(2, "0"), joined: iso(addDays(t, -200 - id.charCodeAt(1) * 9)) });
    });
    // physical rooms
    if (!d.units) {
      d.units = d.catalog.rooms.flatMap(r => buildUnits(r));
      d.units.forEach(u => { const x = rnd(); u.hk = x < .12 ? "Dirty" : x < .2 ? "Inspected" : "Clean"; });
      const ooo = d.units.find(u => u.no === "418"); if (ooo) { ooo.hk = "Out of order"; ooo.note = "AC unit replacement"; }
      ["S4"].forEach(a => d.units.filter(u => u.hk === "Dirty").forEach((u, i) => u.assignee = i % 2 ? "Rosa Delgado" : "Lina Park"));
    }
    // put every live booking in a real room
    const busy = {};
    d.bookings.filter(b => b.status !== "Cancelled").sort((a, b) => a.checkIn.localeCompare(b.checkIn)).forEach(b => {
      const ok = d.units.some(u => u.no === b.roomNo && u.roomId === b.roomId);
      const clash = (busy[b.roomNo] || []).some(x => x.checkIn < b.checkOut && x.checkOut > b.checkIn);
      if (!ok || clash) { const u = d.units.find(u => u.roomId === b.roomId && u.hk !== "Out of order" && !(busy[u.no] || []).some(x => x.checkIn < b.checkOut && x.checkOut > b.checkIn)); if (u) b.roomNo = u.no; }
      (busy[b.roomNo] = busy[b.roomNo] || []).push(b);
      b.source = b.source || pick(["Website", "Website", "Phone", "Walk-in", "Travel agent"]);
      if (b.userId === "U1") b.source = "Website";
    });
    // occupied rooms are not "dirty" from yesterday's turnover
    d.bookings.filter(b => b.status === "Checked in").forEach(b => { const u = d.units.find(x => x.no === b.roomNo); if (u && u.hk === "Out of order") u.hk = "Clean"; });
    d.tables = d.tables || [["T1", 2, "Window"], ["T2", 2, "Window"], ["T3", 2, "Window"], ["T4", 4, "Main room"], ["T5", 4, "Main room"], ["T6", 4, "Main room"], ["T7", 4, "Main room"], ["T8", 6, "Main room"],
      ["T9", 2, "Terrace"], ["T10", 4, "Terrace"], ["T11", 4, "Terrace"], ["T12", 6, "Terrace"], ["P1", 10, "Private room"]].map(([id, seats, zone]) => ({ id, seats, zone, active: true }));
    if (d.reservations.length < 4) {
      const RN = ["James Carter", "Mei Tanaka", "Lucia Romero", "Priya Nair", "Noah Fischer", "Grace Kim", "Arjun Mehta", "Olivia Brown"];
      RN.forEach((n, i) => d.reservations.push({ id: "RS-" + (1190 + i), userId: "G" + (i + 1), guestName: n, date: iso(addDays(t, i < 5 ? 0 : i - 4)), time: ["12:30", "13:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00"][i], people: 2 + (i % 4), notes: i === 2 ? "Birthday — candle on dessert" : "", status: "Confirmed", table: "", phone: "" }));
    }
    d.reservations.forEach(r => { r.table = r.table || ""; });
    d.suppliers = d.suppliers || [
      { id: "SP1", name: "Bay Meats Co.", contact: "Luis Ortega", phone: "+1 (305) 555-0190", email: "orders@baymeats.com", lead: 1, items: ["ribeye", "chicken", "wagyu"] },
      { id: "SP2", name: "Atlantic Seafood", contact: "Jenna Price", phone: "+1 (305) 555-0191", email: "sales@atlanticsea.com", lead: 1, items: ["salmon", "prawn"] },
      { id: "SP3", name: "Sunshine Dairy", contact: "Ravi Patel", phone: "+1 (305) 555-0192", email: "hello@sunshinedairy.com", lead: 2, items: ["burrata", "cream-cheese", "milk"] },
      { id: "SP4", name: "Fine Pantry Imports", contact: "Claire Dubois", phone: "+1 (305) 555-0193", email: "trade@finepantry.com", lead: 4, items: ["pasta", "basmati", "chocolate", "truffle"] }
    ];
    const COST = { ribeye: 14, salmon: 9, chicken: 8, prawn: 26, burrata: 3.2, pasta: 2.1, wagyu: 5.5, basmati: 3, chocolate: 18, "cream-cheese": 7, milk: 1.2, truffle: 120 };
    d.inventory.forEach(i => { i.cost = i.cost ?? COST[i.id] ?? 5; i.supplier = i.supplier || (d.suppliers.find(s => s.items.includes(i.id))?.id || ""); });
    d.purchaseOrders = d.purchaseOrders || [{ id: "PO-1042", supplier: "SP4", created: iso(addDays(t, -6)), status: "Received", lines: [{ item: "basmati", qty: 20, cost: 3 }, { item: "pasta", qty: 40, cost: 2.1 }], by: "Marco Bellini" }];
    d.stockMoves = d.stockMoves || [];
    d.payments = d.payments || d.bookings.filter(b => b.paid).slice(0, 8).map((b, i) => ({ id: "PM-" + (5100 + i), userId: b.userId, guestName: b.guestName, amount: +(nights(b.checkIn, b.checkOut) * b.rate * 1.1).toFixed(2), method: pick(["Card", "Card", "Cash", "Bank transfer"]), type: "Payment", date: b.checkOut + "T11:00:00", by: "Maya Lopez", ref: b.id }));
    d.adjustments = d.adjustments || [];
    d.promos = d.promos || [
      { code: "WELCOME10", type: "percent", value: 10, applies: "all", desc: "10% off for first-time guests", active: true, expires: iso(addDays(t, 60)), uses: 14, max: 200 },
      { code: "DINE15", type: "percent", value: 15, applies: "food", desc: "15% off restaurant charges", active: true, expires: iso(addDays(t, 30)), uses: 31, max: 0 },
      { code: "STAY3", type: "fixed", value: 50, applies: "rooms", desc: "$50 off stays of 3+ nights", active: false, expires: iso(addDays(t, -2)), uses: 9, max: 50 }
    ];
    d.guestMeta = d.guestMeta || { U1: { vip: true, tags: ["Returning", "Anniversary"], notes: "Prefers high floor and oat milk.", phone: "+1 (786) 555-0112" } };
    d.kb = d.kb || [
      { id: "KB1", keys: "spa, massage", answer: "The spa on level 2 is open 9:00 AM – 8:00 PM. A 60-minute massage is $120; I can ask the front desk to book a slot.", on: true },
      { id: "KB2", keys: "pet, dog, cat", answer: "Well-behaved dogs under 15 kg are welcome in Twin Garden rooms for $30 per night.", on: true },
      { id: "KB3", keys: "laundry, dry clean", answer: "Same-day laundry is available if you hand it in before 10:00 AM. Prices are in the room directory.", on: true }
    ];
    d.audit = d.audit || [{ id: "AU-1", at: new Date(Date.now() - 36e5).toISOString(), by: "System", role: "", action: "Upgraded data", detail: "Staff console enabled" }];
    d.notifSeen = d.notifSeen || 0;
    d.v = VERSION;
    return d;
  }

  // ---------- persistence ----------
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { db = null; }
  if (!db || !db.v || db.v < 2) db = seed();
  else if (db.v < VERSION) { try { db = migrate(db); } catch (e) { console.error(e); db = seed(); } }
  // the guest site reads window.SD_DATA; keep it in step with the managed catalogue (same objects, edited in place)
  function applyCatalog() {
    const c = db.catalog;
    ROOMS.splice(0, ROOMS.length, ...c.rooms.filter(r => r.active !== false));
    DISHES.splice(0, DISHES.length, ...c.dishes.filter(x => x.active !== false));
    Object.assign(HOTEL, c.hotel);
    Object.keys(AMENITIES).forEach(k => delete AMENITIES[k]); Object.assign(AMENITIES, c.amenities || DEF_AMEN);
  }
  applyCatalog();
  const listeners = new Set();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage unavailable: keep in memory */ }
    listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  }

  // connected to the backend? (guest actions then go through the API; staff edits are pushed by sync.js)
  const online = () => !!(window.Sync && Sync.online);
  const staffNow = () => { const u = db.session ? db.users.find(x => x.id === db.session) : null; return !!(u && u.role === "admin"); };
  const upsertLocal = (coll, rec) => { const a = db[coll], i = a.findIndex(x => x.id === rec.id); i >= 0 ? a[i] = rec : a.push(rec); };
  const refresh = async () => { try { await Sync.refresh(); } catch (e) { console.warn("[Stay&Dine] refresh failed", e); } };
  const PRIVATE = ["bookings", "orders", "reservations", "payments", "adjustments", "audit"];

  const dish = id => db.catalog.dishes.find(d => d.id === id);
  const room = id => db.catalog.rooms.find(r => r.id === id);
  const orderTotal = o => o.items.reduce((s, it) => s + (dish(it.id)?.price || 0) * it.qty, 0);

  const Store = {
    get db() { return db; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    save, reset() {
      if (online()) { window.UI && UI.toast("Demo data can't be loaded into the live database", "bad"); return; }
      const s = db.session; db = seed(); db.session = s; applyCatalog(); save(); },
    applyCatalog, buildUnits, ROLES, ALL_SECTIONS, DEF,
    replaceDb(next) { if (online()) throw new Error("Restoring a backup over the live database isn't supported. Restore the Postgres database instead."); if (!next || !next.users || !next.bookings) throw new Error("Not a Stay&Dine backup"); const s = db.session; db = next.v < VERSION ? migrate(next) : next; db.session = s; applyCatalog(); save(); },
    log(action, detail = "") { const u = this.user(); db.audit.unshift({ id: uid("AU-"), at: new Date().toISOString(), by: u ? u.name : "Guest", role: u?.staffRole || (u ? "Guest" : ""), action, detail }); if (db.audit.length > 600) db.audit.length = 600; },
    can(section, u = this.user()) { if (!u || u.role !== "admin") return false; const r = db.roles[u.staffRole || "General manager"]; return !r || r.includes(section); },
    util: { today, iso, addDays, parse, nights, uid, DAY },
    dish, room, orderTotal,

    // ---------- auth ----------
    user() { return db.session ? db.users.find(u => u.id === db.session) || null : null; },
    login(email, password) {
      if (online()) return (async () => {
        try {
          const r = await Sync.api("POST", "/api/auth/login", { email: String(email).trim(), password });
          db.session = r.user.id; upsertLocal("users", r.user); await refresh(); save();
          return { user: this.user() || r.user };
        } catch (e) { return { error: e.message }; }
      })();
      const u = db.users.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!u) return { error: "We couldn't find an account with that email." };
      if (u.password !== password) return { error: "That password doesn't match. Try again or reset it." };
      if (u.disabled) return { error: "This account is disabled. Please contact your manager." };
      db.session = u.id; u.lastLogin = new Date().toISOString(); if (u.role === "admin") this.log("Signed in", u.staffRole || ""); save(); return { user: u };
    },
    register({ name, email, password }) {
      if (online()) return (async () => {
        try {
          const r = await Sync.api("POST", "/api/auth/register", { name: name.trim(), email: email.trim(), password });
          db.session = r.user.id; upsertLocal("users", r.user); await refresh(); save();
          return { user: this.user() || r.user };
        } catch (e) { return { error: e.message }; }
      })();
      if (db.users.some(x => x.email.toLowerCase() === email.trim().toLowerCase())) return { error: "An account with this email already exists. Log in instead." };
      const u = { id: uid("U"), name: name.trim(), email: email.trim(), password, role: "guest", diet: "any", joined: iso(today()) };
      db.users.push(u); db.session = u.id; save(); return { user: u };
    },
    logout() {
      if (online()) {
        // forget private data in this browser at once; the server clears the session cookie
        db.session = null; PRIVATE.forEach(k => db[k] = []); db.users = []; save();
        Sync.api("POST", "/api/auth/logout").catch(() => { }).then(refresh).then(() => { window.App && App.route && App.route(); });
        return;
      }
      db.session = null; save(); },

    // ---------- cart (works signed-out; survives login) ----------
    cartCount() { return db.cart.reduce((s, x) => s + x.qty, 0); },
    cartItems() { return db.cart.map(x => ({ ...x, dish: dish(x.id) })).filter(x => x.dish); },
    cartSubtotal() { return this.cartItems().reduce((s, x) => s + x.dish.price * x.qty, 0); },
    addToCart(id, qty = 1) { const dd = dish(id); if (!dd || dd.soldOut || dd.active === false) return false; const l = db.cart.find(x => x.id === id); l ? l.qty += qty : db.cart.push({ id, qty }); save(); },
    setQty(id, qty) { const l = db.cart.find(x => x.id === id); if (!l) return; l.qty = qty; if (qty <= 0) db.cart = db.cart.filter(x => x.id !== id); save(); },
    clearCart() { db.cart = []; save(); },

    favorites() { const u = this.user(); return u ? (db.favorites[u.id] || []) : (db.favorites.anon || []); },
    toggleFav(id) {
      const k = this.user()?.id || "anon"; const f = db.favorites[k] || (db.favorites[k] = []);
      const i = f.indexOf(id); i >= 0 ? f.splice(i, 1) : f.push(id); save();
      if (online() && k !== "anon") Sync.api("PUT", "/api/favorites", { favorites: f.slice() }).catch(e => window.UI && UI.toast(e.message, "bad"));
      return i < 0;
    },

    // ---------- hotel ----------
    roomPrice(r) { return db.priceOverrides[r.id] ?? r.base; },
    activeStay(userId) {
      const t = today();
      return db.bookings.filter(b => b.userId === userId && b.status !== "Cancelled" && b.status !== "Checked out" && parse(b.checkOut) >= t)
        .sort((a, b) => parse(a.checkIn) - parse(b.checkIn))[0] || null;
    },
    myBookings(uidv) { return db.bookings.filter(b => b.userId === uidv).sort((a, b) => b.checkIn.localeCompare(a.checkIn)); },
    // first free physical room of a type for the given nights
    assignUnit(roomId, ci, co, exclude) {
      const busy = new Set(db.bookings.filter(b => b.id !== exclude && b.roomId === roomId && !["Cancelled", "Checked out"].includes(b.status) && b.checkIn < co && b.checkOut > ci).map(b => b.roomNo));
      const rank = { Inspected: 0, Clean: 1, Dirty: 2 };
      return db.units.filter(u => u.roomId === roomId && u.hk !== "Out of order" && !busy.has(u.no)).sort((x, y) => (rank[x.hk] ?? 3) - (rank[y.hk] ?? 3))[0]?.no || null;
    },
    freeUnits(roomId, ci, co, exclude) {
      const busy = new Set(db.bookings.filter(b => b.id !== exclude && !["Cancelled", "Checked out"].includes(b.status) && b.checkIn < co && b.checkOut > ci).map(b => b.roomNo));
      return db.units.filter(u => u.roomId === roomId && u.hk !== "Out of order" && !busy.has(u.no));
    },
    createBooking(data) {
      if (online() && !staffNow()) return (async () => {
        const r = await Sync.api("POST", "/api/bookings", data);      // throws with the server's message (e.g. fully booked)
        upsertLocal("bookings", r.booking); save(); return r.booking;
      })();
      const r = room(data.roomId);
      const no = data.roomNo || this.assignUnit(data.roomId, data.checkIn, data.checkOut) || String(r.floor * 100 + 1);
      const b = { id: uid("BK-"), status: "Confirmed", created: iso(today()), paid: false, source: "Website", ...data, roomNo: no };
      db.bookings.push(b); save(); return b;
    },
    cancelBooking(id) {
      if (online() && !staffNow()) return Sync.api("POST", `/api/bookings/${encodeURIComponent(id)}/cancel`).then(r => { upsertLocal("bookings", r.booking); save(); return r.booking; });
      const b = db.bookings.find(x => x.id === id); if (b) { b.status = "Cancelled"; save(); } },

    // ---------- restaurant ----------
    myOrders(uidv) { return db.orders.filter(o => o.userId === uidv).sort((a, b) => b.created.localeCompare(a.created)); },
    placeOrder(data) {
      if (online() && !staffNow()) return (async () => {
        const r = await Sync.api("POST", "/api/orders", data);        // priced and stock-checked by the server
        upsertLocal("orders", r.order); db.cart = []; save(); return r.order;
      })();
      const o = { id: uid("OR-"), status: "Received", created: new Date().toISOString(), paid: false, ...data };
      db.orders.push(o);
      // inventory draw-down
      o.items.forEach(it => db.inventory.forEach(inv => { if (inv.dishes.includes(it.id)) inv.stock = Math.max(0, +(inv.stock - it.qty * inv.use).toFixed(2)); }));
      db.cart = []; save(); return o;
    },
    reserve(data) {
      if (online() && !staffNow()) return Sync.api("POST", "/api/reservations", data).then(r => { upsertLocal("reservations", r.reservation); save(); return r.reservation; });
      const r = { id: uid("RS-"), status: "Confirmed", ...data }; db.reservations.push(r); save(); return r; },
    myReservations(uidv) { return db.reservations.filter(r => r.userId === uidv).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)); },

    // ---------- reviews ----------
    addReview(rv) {
      if (online() && !staffNow()) return Sync.api("POST", "/api/reviews", rv).then(r => { db.reviews = db.reviews.filter(x => x.id !== r.review.id); db.reviews.unshift(r.review); save(); return r.review; });
      const r = { id: uid("RV-"), date: iso(today()), ...rv }; db.reviews.unshift(r); save(); return r; },

    // ---------- combined bill ----------
    bill(userId) {
      const H = window.SD_DATA.HOTEL;
      const stays = db.bookings.filter(b => b.userId === userId && b.status !== "Cancelled" && !b.paid);
      const orders = db.orders.filter(o => o.userId === userId && !o.paid && o.status !== "Cancelled");
      const roomLines = stays.map(b => { const n = nights(b.checkIn, b.checkOut); return { ref: b.id, label: `${room(b.roomId).name} · Room ${b.roomNo}`, detail: `${n} night${n > 1 ? "s" : ""} × $${b.rate}`, date: b.checkIn, amount: n * b.rate }; });
      const foodLines = orders.map(o => ({ ref: o.id, label: o.mode === "Room Service" ? `Room service to ${o.roomNo}` : o.mode === "Dine-in" ? "Dine-in · Stay&Dine Kitchen" : "Takeaway",
        detail: o.items.map(it => `${it.qty}× ${dish(it.id)?.name}`).join(", "), date: o.created.slice(0, 10), amount: orderTotal(o) }));
      const adjs = (db.adjustments || []).filter(a => a.userId === userId && !a.paid);
      const adjLines = adjs.map(a => ({ ref: a.id, label: a.label, detail: a.detail || "", date: a.date, amount: a.amount }));
      const rooms = roomLines.reduce((s, x) => s + x.amount, 0), food = foodLines.reduce((s, x) => s + x.amount, 0), adjust = +adjLines.reduce((s, x) => s + x.amount, 0).toFixed(2);
      const service = +(food * H.serviceRate).toFixed(2), tax = +(Math.max(0, rooms + food + adjust + service) * H.taxRate).toFixed(2);
      return { roomLines, foodLines, adjLines, rooms, food, adjust, service, tax, total: +Math.max(0, rooms + food + adjust + service + tax).toFixed(2), stays, orders };
    },
    payBill(userId, method = "Card") {
      if (online() && !staffNow()) return Sync.api("POST", "/api/bill/pay", { method: "Card (online)" }).then(async r => { await refresh(); save(); return r; });
      const b = this.bill(userId), u = this.user();
      if (b.total > 0) db.payments.unshift({ id: uid("PM-"), userId, guestName: b.stays[0]?.guestName || b.orders[0]?.guestName || db.users.find(x => x.id === userId)?.name || "Guest", amount: b.total, method, type: "Payment", date: new Date().toISOString(), by: u && u.role === "admin" ? u.name : "Guest (online)", ref: [...b.stays, ...b.orders].map(x => x.id).slice(0, 3).join(", ") });
      db.bookings.forEach(b => { if (b.userId === userId && b.status !== "Cancelled") b.paid = true; });
      db.orders.forEach(o => { if (o.userId === userId) o.paid = true; });
      (db.adjustments || []).forEach(a => { if (a.userId === userId) a.paid = true; });
      save();
    },
    promoCheck(code) {
      const p = db.promos.find(x => x.code.toUpperCase() === String(code).trim().toUpperCase());
      if (!p) return { error: "That code isn't valid." };
      if (!p.active) return { error: "That code is no longer active." };
      if (p.expires && p.expires < iso(today())) return { error: "That code has expired." };
      if (p.max && p.uses >= p.max) return { error: "That code has reached its usage limit." };
      return { promo: p };
    },
    applyPromo(userId, code) {
      if (online() && !staffNow()) return Sync.api("POST", "/api/bill/promo", { code: String(code).trim() })
        .then(r => { upsertLocal("adjustments", r.adjustment); save(); return { adjustment: r.adjustment }; }, e => ({ error: e.message }));
      const c = this.promoCheck(code); if (c.error) return c;
      const p = c.promo;
      if (db.adjustments.some(a => a.userId === userId && !a.paid && a.promo)) return { error: "A promo code is already applied to this bill." };
      const b = this.bill(userId), base = p.applies === "rooms" ? b.rooms : p.applies === "food" ? b.food : b.rooms + b.food;
      if (base <= 0) return { error: `This code applies to ${p.applies === "all" ? "room and restaurant" : p.applies === "rooms" ? "room" : "restaurant"} charges, and there are none on the bill.` };
      const amt = -Math.min(base, p.type === "percent" ? +(base * p.value / 100).toFixed(2) : p.value);
      const a = { id: uid("AD-"), userId, label: `Promo ${p.code}`, detail: p.desc, amount: amt, date: iso(today()), promo: p.code, paid: false };
      db.adjustments.push(a); p.uses++; save(); return { adjustment: a };
    }
  };
  window.Store = Store;
})();
