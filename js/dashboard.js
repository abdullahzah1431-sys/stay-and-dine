/* Stay&Dine — Admin dashboard (staff only): stats, Chart.js charts, and AI panels for pricing, cancellation risk, demand forecast, sentiment and inventory */
(function () {
  const { ROOMS, DISHES } = window.SD_DATA;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const D = window.Admin = {};
  let charts = [];
  const C = { blue: "#1E3A5F", blue2: "#5B7A9E", blueL: "rgba(30,58,95,.08)", gold: "#D4A017", goldL: "rgba(212,160,23,.18)", ok: "#2E9E5B", bad: "#D64545", grid: "#EEF1F5", ink: "#4A5A6E" };

  const GROUPS = [
    ["Overview", [["dashboard", "bi-speedometer2", "Dashboard"], ["reports", "bi-bar-chart-line", "Reports & exports"]]],
    ["Front office", [["bookings", "bi-calendar3", "Bookings"], ["housekeeping", "bi-grid-3x3-gap", "Housekeeping"], ["guests", "bi-people", "Guests"]]],
    ["Restaurant", [["orders", "bi-receipt", "Orders & kitchen"], ["reservations", "bi-calendar-event", "Table reservations"], ["menu", "bi-journal-text", "Menu"], ["inventory", "bi-box-seam", "Inventory & suppliers"]]],
    ["Revenue", [["billing", "bi-wallet2", "Billing & payments"], ["pricing", "bi-currency-dollar", "Pricing"], ["promotions", "bi-ticket-perforated", "Promotions"]]],
    ["AI insights", [["forecasts", "bi-graph-up-arrow", "Forecasts"], ["reviews", "bi-chat-square-text", "Reviews"]]],
    ["Configuration", [["rooms", "bi-door-closed", "Room types"], ["staff", "bi-person-badge", "Staff & roles"], ["settings", "bi-gear", "Hotel settings"], ["ai", "bi-cpu", "AI & integrations"], ["audit", "bi-clock-history", "Audit log"]]]
  ];
  const SECTIONS = GROUPS.flatMap(g => g[1]);
  D.SECTIONS = SECTIONS;

  // ---------- derived data ----------
  const withRisk = () => Store.db.bookings.map(b => { if (!b.risk) { const r = Models.cancellation(b); b.risk = { level: r.level, p: r.probability, reasons: r.reasons }; } return b; });
  const reviewsScored = () => Store.db.reviews.map(r => { if (!r.sentiment) r.sentiment = Models.sentiment(r.text); return r; });
  const activeOrders = () => Store.db.orders.filter(o => ["Received", "Preparing", "Ready"].includes(o.status));
  const lowStock = (fc) => {
    const need = {}; fc.forecast.forEach(f => need[f.dish_id] = f.expected_portions);
    return Store.db.inventory.map(i => {
      const tomorrow = i.dishes.reduce((s, d) => s + (need[d] || 0), 0) * i.use;
      const ratio = i.stock / i.par;
      const level = i.stock < tomorrow ? "Critical" : ratio < .5 ? "Low" : "OK";
      return { ...i, tomorrow: +tomorrow.toFixed(1), ratio, level };
    });
  };
  const todayRevenue = () => {
    const h = Store.db.history.at(-1); const t = U().iso(U().today());
    // on the live database today's history row already counts today's orders (computed by the server); offline it doesn't
    const live = window.Sync && Sync.online ? 0 : Store.db.orders.filter(o => o.created.slice(0, 10) === t).reduce((s, o) => s + Store.orderTotal(o), 0);
    return { rooms: h.roomRevenue, food: h.restRevenue + live, total: h.roomRevenue + h.restRevenue + live };
  };

  D.withRisk = withRisk; D.reviewsScored = reviewsScored; D.activeOrders = activeOrders; D.lowStock = lowStock; D.C = C;
  const chart = D.chart = (canvas, cfg) => { if (!window.Chart || !canvas) return; const c = new Chart(canvas, cfg); charts.push(c); return c; };
  const baseOpts = D.baseOpts = (extra = {}) => ({ responsive: true, maintainAspectRatio: false, animation: { duration: 500 },
    plugins: { legend: { display: false, labels: { color: C.ink, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { family: "Inter" } } }, tooltip: { backgroundColor: "#0F1F33", padding: 10, titleFont: { family: "Inter", weight: "600" }, bodyFont: { family: "Inter" } } },
    scales: { x: { grid: { display: false }, ticks: { color: C.ink, font: { family: "Inter", size: 11 } }, border: { color: C.grid } }, y: { grid: { color: C.grid }, ticks: { color: C.ink, font: { family: "Inter", size: 11 } }, border: { display: false } } }, ...extra });

  // ---------- shell ----------
  D.page = ({ section = "dashboard" }) => {
    const u = Store.user();
    if (!u || u.role !== "admin") return {
      title: "Staff portal · Stay&Dine", admin: true, html: `<div class="auth"><div class="side"><img src="assets/img/hero.jpg" alt=""><div class="in"><span class="eyebrow" style="color:var(--gold)">Staff portal</span><h2 style="margin-top:10px">Bookings, orders, pricing and AI forecasts in one dashboard.</h2><p>For Stay&amp;Dine staff only.${u ? ` You're logged in as ${esc(u.name)}, a guest account.` : ""}</p></div></div>
        <div class="form"><div class="stack" style="width:min(420px,100%)"><a href="#/" class="subtle"><i class="bi bi-arrow-left"></i> Back to guest site</a><div id="authbox"></div></div></div></div>`,
      mount(root) { const box = root.querySelector("#authbox"); if (u) { Store.logout(); UI.renderNav(); } box.innerHTML = UI.authForm("login", "Staff log in required"); box.querySelector("[data-switch]")?.closest("p")?.remove();
        const f = box.querySelector("form"); f.email.value = "admin@stayanddine.com"; UI.bindAuth(box, user => { if (user.role !== "admin") { UI.toast("That account doesn't have staff access", "bad"); Store.logout(); window.App.route(); } else window.App.route(); }); }
    };
    const allowed = SECTIONS.filter(x => Store.can(x[0]));
    const sec = SECTIONS.find(x => x[0] === section) || SECTIONS[0], ok = Store.can(sec[0]);
    if (!allowed.length) return { title: "Staff portal", admin: true, html: `<div class="auth"><div class="form"><div class="empty"><span class="ico"><i class="bi bi-lock"></i></span><b>No sections are enabled for your role</b><span>Ask your general manager to update ${esc(u.staffRole || "your role")} in Staff &amp; roles.</span><button class="btn btn-ghost" onclick="Store.logout();UI.go('/')">Log out</button></div></div></div>` };
    if (!ok && section === "dashboard") { location.replace("#/admin/" + allowed[0][0]); return { admin: true, html: "" }; }
    const alerts = lowStock(Models.forecast()).filter(i => i.level !== "OK").length, act = activeOrders().length;
    const notes = AK.alerts(), unread = notes.filter(n => new Date(n.at).getTime() > (Store.db.notifSeen || 0)).length;
    const counts = { orders: act ? [act, "gold"] : null, inventory: alerts ? [alerts] : null, housekeeping: (() => { const d = Store.db.units.filter(x => x.hk === "Dirty").length; return d ? [d, "warn"] : null; })(), reviews: (() => { const n = Store.db.reviews.filter(r => r.sentiment?.label === "Negative" && !r.reply && !r.hidden).length; return n ? [n] : null; })() };
    let body = "";
    try { body = ok ? D[sec[0]]() : `<div class="box">${AK.empty(`Your role (${esc(u.staffRole)}) doesn't have access to ${esc(sec[2])}. Ask your general manager if you need it.`, "bi-lock")}</div>`; }
    catch (e) { console.error(e); body = `<div class="box">${AK.empty("This section couldn't load: " + esc(e.message), "bi-exclamation-triangle")}</div>`; }
    return { title: sec[2] + " · Stay&Dine Admin", admin: true, html: `<div class="admin">
      <aside class="a-side" id="aside"><a class="brand" href="#/admin"><span class="brand-mark"><i class="bi bi-building"></i></span><span>Stay&amp;Dine</span></a>
        <nav class="a-nav">${GROUPS.map(([g, items]) => { const vis = items.filter(x => Store.can(x[0])); return vis.length ? `<span class="lbl">${g}</span>` + vis.map(([k, i, l]) => { const c = counts[k]; return `<a href="#/admin/${k}" class="${k === sec[0] ? "on" : ""}"><i class="bi ${i}"></i><span>${l}</span>${c ? `<span class="cnt ${c[1] || ""}">${c[0]}</span>` : ""}</a>`; }).join("") : ""; }).join("")}</nav>
        <div class="bottom"><a href="#/"><i class="bi bi-box-arrow-up-right"></i>Guest website</a><button id="alogout"><i class="bi bi-box-arrow-right"></i>Logout</button>
          <div class="row" style="padding:12px 12px 0;gap:10px;flex-wrap:nowrap"><span class="avatar" style="background:var(--gold);color:var(--blue-900)">${UI.initials(u.name)}</span><div style="line-height:1.3;min-width:0"><div style="color:#fff;font-size:.85rem;font-weight:600">${esc(u.name)}</div><div style="font-size:.75rem">${esc(u.staffRole || u.title || "Staff")}</div></div></div></div></aside>
      <div class="a-scrim" id="ascrim"></div>
      <main class="a-main"><div class="a-top"><button class="icon-btn a-burger" id="aburger" aria-label="Menu"><i class="bi bi-list"></i></button><div class="a-title"><h1>${sec[2]}</h1><span class="date">${UI.date(U().iso(U().today()), { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span></div>
        <span class="spacer"></span>
        <div class="gsearch">${AK.search("gq", "Search guests, bookings, orders…")}<div class="gs-res" id="gsres" hidden></div></div>
        <span class="badge b-ai a-src" title="AI model source"><i class="bi bi-cpu"></i>${API.USE_BACKEND ? "Flask models" : "Demo models"}</span>
        <div class="bell"><button class="icon-btn" id="bellbtn" aria-label="Notifications (${unread} new)"><i class="bi bi-bell"></i>${unread ? `<span class="bdg">${unread > 9 ? "9+" : unread}</span>` : ""}</button>
          <div class="bell-pop" id="bellpop" hidden><div class="row" style="justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--line)"><b>Notifications</b><button class="btn-link" id="bellread">Mark all as read</button></div>
            <div class="bell-list">${notes.slice(0, 14).map(n => `<a href="${n.href}" class="${new Date(n.at).getTime() > (Store.db.notifSeen || 0) ? "new" : ""}"><span class="ic ${n.kind}"><i class="bi ${n.icon}"></i></span><span><span>${esc(n.text)}</span><span class="subtle" style="display:block;font-size:.75rem">${AK.ago(n.at)}</span></span></a>`).join("") || `<p class="muted" style="padding:16px">You're all caught up.</p>`}</div></div></div></div>
        <div class="a-content" id="acontent">${body}</div></main></div>`,
      mount(root) {
        charts.forEach(c => c.destroy()); charts = [];
        root.querySelector("#alogout").onclick = () => { Store.log("Signed out"); Store.logout(); UI.renderNav(); UI.toast("Logged out of the staff portal"); UI.go("/"); };
        const side = root.querySelector("#aside"), scrim = root.querySelector("#ascrim");
        root.querySelector("#aburger").onclick = () => { side.classList.toggle("open"); scrim.classList.toggle("on", side.classList.contains("open")); };
        scrim.onclick = () => { side.classList.remove("open"); scrim.classList.remove("on"); };
        side.querySelector("a.on")?.scrollIntoView({ block: "nearest" });
        // notifications
        const pop = root.querySelector("#bellpop");
        root.querySelector("#bellbtn").onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; };
        root.querySelector("#bellread").onclick = () => { Store.db.notifSeen = Date.now(); Store.save(); window.App.route(); };
        // global search
        const gq = root.querySelector("#gq"), gr = root.querySelector("#gsres");
        gq.oninput = () => {
          const q = gq.value.trim().toLowerCase(); if (q.length < 2) { gr.hidden = true; return; }
          const hits = [];
          if (Store.can("guests")) AK.guests().filter(g => (g.name + " " + g.email).toLowerCase().includes(q)).slice(0, 4).forEach(g => hits.push([`#/admin/guests?g=${g.id}`, "bi-person", g.name, g.inHouse ? `In house · Room ${g.inHouse.roomNo}` : `${g.stays.length} stays`]));
          if (Store.can("bookings")) Store.db.bookings.filter(b => (b.id + " " + b.guestName + " " + b.roomNo).toLowerCase().includes(q)).slice(0, 4).forEach(b => hits.push([`#/admin/bookings?b=${b.id}`, "bi-calendar3", `${b.id} · ${b.guestName}`, `Room ${b.roomNo} · ${UI.date(b.checkIn)} · ${b.status}`]));
          if (Store.can("orders")) Store.db.orders.filter(o => (o.id + " " + o.guestName).toLowerCase().includes(q)).slice(0, 3).forEach(o => hits.push([`#/admin/orders?o=${o.id}`, "bi-receipt", `${o.id} · ${o.guestName}`, `${o.mode} · ${o.status}`]));
          if (Store.can("menu")) Store.db.catalog.dishes.filter(d => d.name.toLowerCase().includes(q)).slice(0, 3).forEach(d => hits.push(["#/admin/menu", "bi-journal-text", d.name, d.cat + " · " + money(d.price)]));
          gr.innerHTML = hits.map(([h, i, t, sub]) => `<a href="${h}"><i class="bi ${i}"></i><span><b>${esc(t)}</b><span class="subtle" style="display:block;font-size:.78rem">${esc(sub)}</span></span></a>`).join("") || `<p class="muted" style="padding:12px 14px;margin:0">No matches</p>`;
          gr.hidden = false;
        };
        gq.onkeydown = e => { if (e.key === "Escape") { gq.value = ""; gr.hidden = true; } if (e.key === "Enter") gr.querySelector("a")?.click(); };
        const outside = e => { if (!e.target.closest(".gsearch")) gr.hidden = true; if (!e.target.closest(".bell")) pop.hidden = true; if (!document.body.contains(root.querySelector("#gq"))) document.removeEventListener("click", outside); };
        document.addEventListener("click", outside);
        if (ok) (D["mount_" + sec[0]] || (() => { }))(root, new URLSearchParams((location.hash.split("?")[1]) || ""));
      } };
  };
  D.unmount = () => { charts.forEach(c => c.destroy()); charts = []; };

  // ======================= DASHBOARD =======================
  D.dashboard = () => {
    const h = Store.db.history, occ = h.at(-1).occupancy, occY = h.at(-2).occupancy, rev = todayRevenue(), revY = h.at(-2).roomRevenue + h.at(-2).restRevenue;
    const R = reviewsScored(), pos = R.filter(r => r.sentiment.label === "Positive").length, avgStars = R.reduce((s, r) => s + r.stars, 0) / R.length;
    const fc = Models.forecast(), inv = lowStock(fc).filter(i => i.level !== "OK").sort((a, b) => a.ratio - b.ratio);
    const risky = withRisk().filter(b => b.status === "Confirmed").sort((a, b) => b.risk.p - a.risk.p).slice(0, 5);
    const pricing = ROOMS.map(r => ({ r, cur: Store.roomPrice(r), ai: Models.price({ room_type: r.id }).suggested_price })).filter(x => Math.abs(x.ai - x.cur) / x.cur > .04);
    const delta = (a, b, pct = true) => { const d = pct ? (a - b) / b * 100 : (a - b) * 100; return `<span class="d ${d >= 0 ? "up" : "down"}"><i class="bi ${d >= 0 ? "bi-arrow-up-right" : "bi-arrow-down-right"}"></i>${Math.abs(d).toFixed(1)}${pct ? "%" : " pts"} vs yesterday</span>`; };
    const t = U().iso(U().today()), db = Store.db;
    const arrivals = db.bookings.filter(b => b.status === "Confirmed" && b.checkIn === t).length, departs = db.bookings.filter(b => b.status === "Checked in" && b.checkOut <= t).length;
    const dirty = db.units.filter(u => u.hk === "Dirty").length, covers = db.reservations.filter(r => r.date === t && !["Cancelled", "No-show"].includes(r.status)).reduce((s, r) => s + +r.people, 0);
    const owed = AK.guests().reduce((s, g) => s + g.balance, 0);
    const glance = [["bookings", "bi-box-arrow-in-right", "Arrivals today", arrivals], ["bookings", "bi-box-arrow-right", "Departures", departs], ["housekeeping", "bi-bucket", "Rooms to clean", dirty], ["reservations", "bi-people", "Covers booked today", covers], ["billing", "bi-wallet2", "Open balances", money(Math.round(owed))]].filter(g => Store.can(g[0]));
    const quick = [["bookings", "bi-calendar-plus", "New booking", () => AK.bookingEditor(null)], ["orders", "bi-receipt", "New order", () => AK.newOrder()], ["menu", "bi-journal-plus", "Add dish", () => AK.dishEditor(null)], ["guests", "bi-person-plus", "Find a guest", () => UI.go("/admin/guests")], ["settings", "bi-gear", "Settings", () => UI.go("/admin/settings")]].filter(q => Store.can(q[0]));
    D._quick = quick;
    const top = `<div class="glance">${glance.map(([k, i, l, v]) => `<a href="#/admin/${k}" class="gl"><i class="bi ${i}"></i><span><b>${v}</b><span>${l}</span></span></a>`).join("")}<div class="qa-row">${quick.map(([, i, l], n) => `<button class="btn btn-ghost btn-sm" data-qa="${n}"><i class="bi ${i}"></i>${l}</button>`).join("")}</div></div>`;
    return top + `<div class="stats">
      <div class="stat"><span class="k"><i class="bi bi-door-open"></i>Occupancy</span><span class="v">${Math.round(occ * 100)}%</span>${delta(occ, occY, false)}</div>
      <div class="stat"><span class="k"><i class="bi bi-cash-stack"></i>Today's revenue</span><span class="v">${money(Math.round(rev.total))}</span>${delta(rev.total, revY)}</div>
      <div class="stat"><span class="k"><i class="bi bi-receipt"></i>Active orders</span><span class="v">${activeOrders().length}</span><span class="d subtle">${activeOrders().filter(o => o.mode === "Room Service").length} room service</span></div>
      <div class="stat"><span class="k"><i class="bi bi-emoji-smile"></i>Average sentiment</span><span class="v">${Math.round(pos / R.length * 100)}% <small style="font-size:.9rem;color:var(--ink-3);font-weight:500">positive</small></span><span class="d subtle">${avgStars.toFixed(1)} ★ across ${R.length} reviews</span></div></div>
    <div class="cards3"><div class="box"><div class="box-h"><h3>Occupancy, last 30 days</h3><span class="subtle">Avg ${Math.round(h.reduce((s, x) => s + x.occupancy, 0) / h.length * 100)}%</span></div><div class="chart-box"><canvas id="c-occ" aria-label="Occupancy line chart"></canvas></div></div>
      <div class="box"><div class="box-h"><h3>Sentiment split</h3><a href="#/admin/reviews" class="subtle">All reviews</a></div><div class="chart-box" style="height:200px"><canvas id="c-sent" aria-label="Sentiment pie chart"></canvas></div>
        <div class="row" style="justify-content:center;gap:18px;margin-top:12px;font-size:.85rem"><span class="row" style="gap:6px"><span class="dot" style="background:${C.ok}"></span>Positive ${pos}</span><span class="row" style="gap:6px"><span class="dot" style="background:${C.bad}"></span>Negative ${R.length - pos}</span></div></div></div>
    <div class="cards2"><div class="box"><div class="box-h"><h3>Revenue: rooms vs restaurant</h3><div class="row" style="gap:14px;font-size:.8rem"><span class="row" style="gap:6px"><span class="dot" style="background:${C.blue}"></span>Rooms</span><span class="row" style="gap:6px"><span class="dot" style="background:${C.gold}"></span>Restaurant</span></div></div><div class="chart-box"><canvas id="c-rev"></canvas></div></div>
      <div class="box"><div class="box-h"><h3>Food demand forecast <span class="badge b-ai"><i class="bi bi-stars"></i>Tomorrow</span></h3><a href="#/admin/forecasts" class="subtle">Details</a></div><div class="chart-box"><canvas id="c-fc"></canvas></div></div></div>
    <div class="cards3" style="grid-template-columns:1fr 1fr 1fr">
      <div class="box"><div class="box-h"><h3><i class="bi bi-exclamation-triangle" style="color:var(--error)"></i>Inventory alerts</h3><a href="#/admin/inventory" class="subtle">Manage</a></div>
        ${inv.slice(0, 5).map(i => `<div class="alert-row"><span class="ic ${i.level === "Critical" ? "bad" : "warn"}"><i class="bi bi-box-seam"></i></span><div><b style="font-size:.9rem;${i.level === "Critical" ? "color:var(--error)" : ""}">${esc(i.name)}</b><div class="subtle">${i.stock} ${i.unit} left · need ~${i.tomorrow} tomorrow</div></div><span class="badge ${i.level === "Critical" ? "b-bad" : "b-warn"}">${i.level}</span></div>`).join("") || `<p class="muted">All stock levels are healthy.</p>`}</div>
      <div class="box"><div class="box-h"><h3><i class="bi bi-shield-exclamation" style="color:var(--warn)"></i>Cancellation risk</h3><a href="#/admin/bookings" class="subtle">All bookings</a></div>
        ${risky.map(b => `<div class="alert-row"><span class="avatar" style="background:var(--blue-50);color:var(--blue)">${UI.initials(b.guestName)}</span><div><b style="font-size:.9rem">${esc(b.guestName)}</b><div class="subtle">${esc(Store.room(b.roomId).name)} · ${UI.date(b.checkIn)}</div></div>${UI.riskBadge(b.risk)}</div>`).join("")}</div>
      <div class="box"><div class="box-h"><h3><i class="bi bi-currency-dollar" style="color:var(--gold-600)"></i>Pricing suggestions</h3><a href="#/admin/pricing" class="subtle">Review</a></div>
        ${pricing.slice(0, 5).map(x => { const d = (x.ai - x.cur) / x.cur * 100; return `<div class="alert-row"><img src="${x.r.img}" alt="" style="width:34px;height:34px;border-radius:10px;object-fit:cover"><div><b style="font-size:.9rem">${esc(x.r.name)}</b><div class="subtle">${money(x.cur)} → <b style="color:var(--ink)">${money(x.ai)}</b></div></div><span class="delta ${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${d.toFixed(0)}%</span></div>`; }).join("") || `<p class="muted">Current prices match the model.</p>`}</div></div>`;
  };
  D.mount_dashboard = root => {
    root.querySelectorAll("[data-qa]").forEach(b => b.onclick = () => D._quick[+b.dataset.qa][3]());
    const h = Store.db.history, R = reviewsScored(), pos = R.filter(r => r.sentiment.label === "Positive").length, fc = Models.forecast().forecast.slice(0, 8);
    chart(root.querySelector("#c-occ"), { type: "line", data: { labels: h.map(x => UI.date(x.date, { month: "short", day: "numeric" })), datasets: [{ data: h.map(x => Math.round(x.occupancy * 100)), borderColor: C.blue, backgroundColor: C.blueL, fill: true, tension: .35, pointRadius: h.map((_, i) => i === h.length - 1 ? 4 : 0), pointBackgroundColor: C.gold, borderWidth: 2 }] },
      options: baseOpts({ scales: { x: { grid: { display: false }, ticks: { color: C.ink, maxTicksLimit: 8, font: { size: 11 } } }, y: { min: 40, max: 100, grid: { color: C.grid }, ticks: { color: C.ink, callback: v => v + "%", font: { size: 11 } }, border: { display: false } } } }) });
    chart(root.querySelector("#c-sent"), { type: "doughnut", data: { labels: ["Positive", "Negative"], datasets: [{ data: [pos, R.length - pos], backgroundColor: [C.ok, C.bad], borderWidth: 3, borderColor: "#fff" }] }, options: { responsive: true, maintainAspectRatio: false, cutout: "68%", plugins: { legend: { display: false } } } });
    const last7 = h.slice(-7);
    chart(root.querySelector("#c-rev"), { type: "bar", data: { labels: last7.map(x => UI.date(x.date, { weekday: "short" })), datasets: [{ label: "Rooms", data: last7.map(x => x.roomRevenue), backgroundColor: C.blue, borderRadius: 6, maxBarThickness: 22 }, { label: "Restaurant", data: last7.map(x => x.restRevenue), backgroundColor: C.gold, borderRadius: 6, maxBarThickness: 22 }] },
      options: baseOpts({ scales: { x: { grid: { display: false }, ticks: { color: C.ink } }, y: { grid: { color: C.grid }, ticks: { color: C.ink, callback: v => "$" + (v / 1000) + "k" }, border: { display: false } } } }) });
    chart(root.querySelector("#c-fc"), { type: "bar", data: { labels: fc.map(f => f.name.replace(/Stay&Dine |Signature /, "").split(" ").slice(0, 2).join(" ")), datasets: [{ label: "Expected portions", data: fc.map(f => f.expected_portions), backgroundColor: fc.map((_, i) => i < 3 ? C.gold : C.blue2), borderRadius: 6, maxBarThickness: 26 }] }, options: baseOpts() });
  };

  // ======================= FORECASTS =======================
  D.forecasts = () => { const fc = Models.forecast();
    return `<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><span class="k"><i class="bi bi-calendar-event"></i>Forecast for</span><span class="v" style="font-size:1.35rem">${UI.date(fc.date, { weekday: "long", month: "short", day: "numeric" })}</span><span class="d subtle">${fc.weekend ? "Weekend demand uplift applied" : "Weekday pattern"}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-egg-fried"></i>Total portions expected</span><span class="v">${fc.forecast.reduce((s, f) => s + f.expected_portions, 0)}</span><span class="d subtle">Across ${fc.forecast.length} dishes</span></div>
      <div class="stat"><span class="k"><i class="bi bi-trophy"></i>Top dish</span><span class="v" style="font-size:1.25rem">${esc(fc.forecast[0].name)}</span><span class="d subtle">${fc.forecast[0].expected_portions} portions</span></div></div>
    <div class="box"><div class="box-h"><h3>Expected portions per dish <span class="badge b-ai"><i class="bi bi-stars"></i>Time-series model</span></h3><span class="subtle">Bars: expected · line: last 7-day average</span></div><div class="chart-box" style="height:320px"><canvas id="c-fc2"></canvas></div></div>
    <div class="box"><div class="box-h"><h3>Prep sheet</h3><span class="subtle">GET /forecast-food</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dish</th><th>Category</th><th class="r">Last 7-day avg</th><th class="r">Expected tomorrow</th><th class="r">Range</th></tr></thead>
      <tbody>${fc.forecast.map(f => `<tr><td><b style="font-weight:600">${esc(f.name)}</b></td><td class="subtle">${f.category}</td><td class="r">${f.last_7_avg}</td><td class="r"><b>${f.expected_portions}</b></td><td class="r subtle">${f.low}–${f.high}</td></tr>`).join("")}</tbody></table></div></div>`; };
  D.mount_forecasts = root => { const fc = Models.forecast().forecast;
    chart(root.querySelector("#c-fc2"), { data: { labels: fc.map(f => f.name.split(" ").slice(0, 2).join(" ")), datasets: [
      { type: "bar", label: "Expected", data: fc.map(f => f.expected_portions), backgroundColor: C.gold, borderRadius: 5, maxBarThickness: 22, order: 2 },
      { type: "line", label: "7-day avg", data: fc.map(f => f.last_7_avg), borderColor: C.blue, pointRadius: 3, pointBackgroundColor: C.blue, borderWidth: 2, tension: .3, order: 1 }] },
      options: baseOpts({ plugins: { legend: { display: true, position: "bottom", labels: { color: C.ink, usePointStyle: true, boxWidth: 8 } }, tooltip: { backgroundColor: "#0F1F33" } } }) }); };

})();
