/* Stay&Dine staff console — revenue: Billing & payments (folios, charges, refunds), Promotions, Reports & exports */
(function () {
  const D = window.Admin, K = window.AK;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const db = () => Store.db;
  const H = () => db().catalog.hotel;

  // ============================================================ BILLING
  const folios = () => K.guests().filter(g => g.balance > 0).map(g => ({ g, b: Store.bill(g.id) })).sort((a, c) => c.b.total - a.b.total);
  const invoiceHtml = (g, b) => {
    const rows = [...b.roomLines, ...b.foodLines, ...b.adjLines].map(l => `<tr><td>${esc(l.label)}<br><small style="color:#7B8898">${esc(l.detail)}</small></td><td>${l.date}</td><td style="text-align:right">${money2(l.amount)}</td></tr>`).join("");
    return `<!doctype html><meta charset="utf-8"><title>${esc(H().name)} invoice</title><body style="font-family:Inter,Arial;padding:40px;color:#142235;max-width:780px;margin:auto"><h1 style="color:#1E3A5F;margin:0">${esc(H().name)}</h1><p style="color:#4A5A6E">${esc(H().address)}<br>${esc(H().phone)} · ${esc(H().email)}</p>
      <h2>Invoice</h2><p>${esc(g.name)}${g.email ? " · " + esc(g.email) : ""}<br>Issued ${new Date().toLocaleDateString()}</p>
      <table style="width:100%;border-collapse:collapse" border="1" cellpadding="8"><tr><th align="left">Item</th><th>Date</th><th align="right">Amount</th></tr>${rows}</table>
      <p style="text-align:right">Service ${money2(b.service)} · Taxes ${money2(b.tax)}<br><b style="font-size:1.2em">Total ${money2(b.total)}</b></p></body>`;
  };
  K.folio = gid => {
    const g = K.guests().find(x => x.id === gid); if (!g) return;
    const b = Store.bill(gid), line = (l, rm) => `<tr><td><b style="font-weight:600">${esc(l.label)}</b><div class="subtle">${esc(l.detail)}</div></td><td class="subtle" style="white-space:nowrap">${UI.date(l.date, { month: "short", day: "numeric" })}</td><td class="subtle">${l.ref}</td><td class="r">${money2(l.amount)}</td><td class="r">${rm ? `<button class="icon-btn" data-rmadj="${l.ref}" aria-label="Remove line"><i class="bi bi-x"></i></button>` : ""}</td></tr>`;
    const m = UI.modal(`<div class="stack" style="gap:16px"><div class="row" style="justify-content:space-between"><div><h2>Folio · ${esc(g.name)}</h2><p class="muted">${g.inHouse ? `In house · Room ${g.inHouse.roomNo} until ${UI.date(g.inHouse.checkOut)}` : "Not in house"}${g.email ? " · " + esc(g.email) : ""}</p></div><b class="num" style="font-size:1.4rem">${money2(b.total)}</b></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Item</th><th>Date</th><th>Ref</th><th class="r">Amount</th><th></th></tr></thead><tbody>
        <tr class="group"><td colspan="5">Room charges</td></tr>${b.roomLines.map(l => line(l)).join("") || '<tr><td colspan="5" class="subtle">None</td></tr>'}
        <tr class="group"><td colspan="5">Restaurant</td></tr>${b.foodLines.map(l => line(l)).join("") || '<tr><td colspan="5" class="subtle">None</td></tr>'}
        <tr class="group"><td colspan="5">Charges, discounts &amp; promos</td></tr>${b.adjLines.map(l => line(l, true)).join("") || '<tr><td colspan="5" class="subtle">None</td></tr>'}</tbody></table></div>
      <div class="bill-totals"><div><span class="muted">Subtotal</span><span>${money2(b.rooms + b.food + b.adjust)}</span></div><div><span class="muted">Service (${Math.round(H().serviceRate * 100)}% of food)</span><span>${money2(b.service)}</span></div><div><span class="muted">Taxes (${Math.round(H().taxRate * 100)}%)</span><span>${money2(b.tax)}</span></div><div class="gt"><span>Total due</span><span>${money2(b.total)}</span></div></div>
      <div class="cards2"><form class="stack" id="fo-adj" style="gap:10px"><b>Add a charge or discount</b><div class="row" style="gap:6px">${[["Late check-out", H().lateCheckoutFee || 40], ["Minibar", 18], ["Parking", 35], ["Laundry", 25]].map(([l, a]) => `<button type="button" class="chip" data-q="${esc(l)}|${a}">${esc(l)} ${money(a)}</button>`).join("")}</div>
          <div class="row" style="gap:8px;flex-wrap:nowrap"><input class="input" id="fo-l" placeholder="Description" style="flex:1" aria-label="Description"><input class="input" id="fo-a" type="number" step="0.01" placeholder="±0.00" style="width:110px" aria-label="Amount"><button class="btn btn-ghost">Add</button></div><span class="subtle" style="font-size:.76rem">Use a negative amount for a discount or goodwill credit.</span></form>
        <form class="stack" id="fo-promo" style="gap:10px"><b>Promo code</b><div class="row" style="gap:8px;flex-wrap:nowrap"><input class="input" id="fo-pc" placeholder="WELCOME10" style="flex:1" aria-label="Promo code"><button class="btn btn-ghost">Apply</button></div><span class="err" data-perr style="color:var(--error);font-size:.8rem"></span></form></div>
      <div class="row editor-foot"><button class="btn btn-ghost" id="fo-inv"><i class="bi bi-download"></i>Invoice</button><span class="spacer"></span>${b.total > 0 ? `<select class="input sel-sm" id="fo-m" aria-label="Payment method">${["Card", "Cash", "Bank transfer", "City ledger"].map(x => `<option>${x}</option>`).join("")}</select><button class="btn btn-gold" id="fo-pay"><i class="bi bi-cash-coin"></i>Take payment ${money2(b.total)}</button>` : '<span class="badge b-ok">Settled</span>'}</div></div>`, { wide: true });
    const re = () => { m.close(); K.refresh(); setTimeout(() => K.folio(gid), 60); };
    const reLive = () => { m.close(); setTimeout(() => K.folio(gid), 60); };   // K.api has already re-rendered the page
    m.el.querySelectorAll("[data-q]").forEach(c => c.onclick = () => { const [l, a] = c.dataset.q.split("|"); m.el.querySelector("#fo-l").value = l; m.el.querySelector("#fo-a").value = a; });
    m.el.querySelector("#fo-adj").onsubmit = e => { e.preventDefault(); const l = m.el.querySelector("#fo-l").value.trim(), a = +m.el.querySelector("#fo-a").value; if (!l || !a) { UI.toast("Add a description and an amount", "bad"); return; }
      if (K.live()) { K.api("POST", `/api/admin/folios/${encodeURIComponent(gid)}/adjustments`, { label: l, amount: a }, reLive); return; }
      db().adjustments.push({ id: U().uid("AD-"), userId: gid, label: l, detail: a < 0 ? "Discount" : "Charge", amount: +a.toFixed(2), date: K.today(), paid: false, by: K.me()?.name }); K.commit(a < 0 ? "Added discount" : "Added charge", `${g.name} · ${l} ${money2(a)}`); re(); };
    m.el.querySelector("#fo-promo").onsubmit = e => { e.preventDefault();
      if (K.live()) { Sync.api("POST", "/api/bill/promo", { userId: gid, code: m.el.querySelector("#fo-pc").value.trim() }).then(async () => { try { await Sync.refresh(); } catch (x) { } re(); }, x => { m.el.querySelector("[data-perr]").textContent = x.message; }); return; }
      const r = Store.applyPromo(gid, m.el.querySelector("#fo-pc").value); if (r.error) { m.el.querySelector("[data-perr]").textContent = r.error; return; } K.commit("Applied promo", `${g.name} · ${r.adjustment.label}`); re(); };
    m.el.querySelectorAll("[data-rmadj]").forEach(x => x.onclick = () => { if (K.live()) return K.api("DELETE", `/api/admin/adjustments/${encodeURIComponent(x.dataset.rmadj)}`, null, reLive); const a = db().adjustments.find(y => y.id === x.dataset.rmadj); if (a.promo) { const p = db().promos.find(y => y.code === a.promo); if (p) p.uses = Math.max(0, p.uses - 1); } db().adjustments = db().adjustments.filter(y => y !== a); K.commit("Removed folio line", `${g.name} · ${a.label}`); re(); });
    m.el.querySelector("#fo-inv").onclick = () => K.download(`invoice-${g.name.replace(/\s+/g, "-")}.html`, invoiceHtml(g, Store.bill(gid)), "text/html");
    m.el.querySelector("#fo-pay")?.addEventListener("click", () => { const meth = m.el.querySelector("#fo-m").value;
      if (K.live()) { m.close(); return K.api("POST", "/api/bill/pay", { userId: gid, method: meth }, r => UI.toast(`${money2(r.total)} received by ${meth.toLowerCase()}`, "ok")); }
      Store.payBill(gid, meth); K.commit("Took payment", `${g.name} · ${money2(b.total)} · ${meth}`); UI.toast(`${money2(b.total)} received by ${meth.toLowerCase()}`, "ok"); m.close(); K.refresh(); });
  };
  D.billing = () => {
    const st = K.st("billing", { tab: "open" }), F = folios(), P = db().payments, t = K.today();
    const today = P.filter(p => p.date.slice(0, 10) === t), refunds = P.filter(p => p.type === "Refund");
    const head = `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-hourglass"></i>Outstanding</span><span class="v">${money(Math.round(K.sum(F, x => x.b.total)))}</span><span class="d subtle">${F.length} open folios</span></div>
      <div class="stat"><span class="k"><i class="bi bi-cash-coin"></i>Collected today</span><span class="v">${money(Math.round(K.sum(today.filter(p => p.type === "Payment"), p => p.amount)))}</span><span class="d subtle">${today.length} transactions</span></div>
      <div class="stat"><span class="k"><i class="bi bi-door-open"></i>In-house balance</span><span class="v">${money(Math.round(K.sum(F.filter(x => x.g.inHouse), x => x.b.total)))}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-arrow-return-left"></i>Refunds</span><span class="v">${money(Math.abs(Math.round(K.sum(refunds, p => p.amount))))}</span><span class="d subtle">${refunds.length} issued</span></div></div>`;
    const tabs = K.tabs("billing", [["open", "bi-folder2-open", "Open folios", F.length], ["ledger", "bi-journal-check", "Payments ledger"]], st.tab);
    if (st.tab === "ledger") return head + `<div class="box"><div class="box-h">${tabs}<button class="btn btn-ghost btn-sm" id="pm-csv"><i class="bi bi-download"></i>Export</button></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ref</th><th>Date</th><th>Guest</th><th>Method</th><th>Taken by</th><th class="r">Amount</th><th class="r"></th></tr></thead><tbody>
      ${P.map(p => { const refunded = -K.sum(P.filter(x => x.type === "Refund" && x.of === p.id), x => x.amount); return `<tr><td class="subtle">${p.id}<div style="font-size:.72rem">${esc(p.ref || "")}</div></td><td class="subtle">${K.dt(p.date)}</td><td><b style="font-weight:600">${esc(p.guestName)}</b></td><td>${esc(p.method)}</td><td class="subtle">${esc(p.by || "")}</td>
        <td class="r" style="font-weight:600;color:${p.amount < 0 ? "var(--error)" : "inherit"}">${money2(p.amount)}${p.type === "Refund" ? '<div class="subtle">Refund</div>' : refunded ? `<div class="subtle">${money2(refunded)} refunded</div>` : ""}</td><td class="r">${p.type === "Payment" && refunded < p.amount ? `<button class="btn btn-ghost btn-sm" data-refund="${p.id}"><i class="bi bi-arrow-return-left"></i>Refund</button>` : ""}</td></tr>`; }).join("") || K.emptyRow(7, "No payments yet.")}</tbody></table></div></div>`;
    return head + `<div class="box"><div class="box-h">${tabs}<span class="subtle">Room nights, restaurant charges and adjustments per guest</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Guest</th><th>Status</th><th class="r">Rooms</th><th class="r">Restaurant</th><th class="r">Adjustments</th><th class="r">Total due</th><th class="r"></th></tr></thead><tbody>
      ${F.map(({ g, b }) => `<tr><td><div class="row" style="gap:10px;flex-wrap:nowrap">${K.avatar(g.name)}<b style="font-weight:600">${esc(g.name)}</b></div></td><td>${g.inHouse ? `<span class="badge b-ok">In house · ${g.inHouse.roomNo}</span>` : '<span class="badge b-warn">Departed / not arrived</span>'}</td><td class="r">${money2(b.rooms)}</td><td class="r">${money2(b.food)}</td><td class="r" style="color:${b.adjust < 0 ? "var(--success)" : "inherit"}">${b.adjust ? money2(b.adjust) : "—"}</td><td class="r"><b>${money2(b.total)}</b></td><td class="r"><button class="btn btn-primary btn-sm" data-fo="${g.id}"><i class="bi bi-folder2-open"></i>Open</button></td></tr>`).join("") || K.emptyRow(7, "No open balances. Every folio is settled.")}</tbody></table></div></div>`;
  };
  D.mount_billing = (root, qs) => {
    K.bindTabs(root, "billing");
    root.querySelectorAll("[data-fo]").forEach(b => b.onclick = () => K.folio(b.dataset.fo));
    root.querySelector("#pm-csv")?.addEventListener("click", () => K.csv(`payments-${K.today()}.csv`, [["Ref", "Date", "Guest", "Type", "Method", "Amount", "Taken by", "For"], ...db().payments.map(p => [p.id, p.date, p.guestName, p.type, p.method, p.amount, p.by, p.ref])]));
    root.querySelectorAll("[data-refund]").forEach(b => b.onclick = () => { const p = db().payments.find(x => x.id === b.dataset.refund), done = -K.sum(db().payments.filter(x => x.type === "Refund" && x.of === p.id), x => x.amount), left = +(p.amount - done).toFixed(2);
      K.editor({ title: `Refund ${p.id}`, sub: `${esc(p.guestName)} paid ${money2(p.amount)} by ${esc(p.method)}. Up to ${money2(left)} can be refunded.`, wide: false, saveLabel: "Issue refund",
        fields: [{ k: "amount", l: "Refund amount", t: "money", min: 0.01, req: true }, { k: "reason", l: "Reason", t: "select", o: ["Service recovery", "Overcharge", "Cancelled stay", "Duplicate payment", "Other"] }, { k: "note", l: "Note" }], vals: { amount: left },
        save(v) { if (v.amount > left) return `You can refund at most ${money2(left)}.`;
          if (K.live()) return K.apiSave("POST", `/api/admin/payments/${encodeURIComponent(p.id)}/refund`, v, () => UI.toast(`${money2(v.amount)} refunded to ${esc(p.guestName)}`, "ok"));
          db().payments.unshift({ id: U().uid("RF-"), of: p.id, userId: p.userId, guestName: p.guestName, amount: -v.amount, method: p.method, type: "Refund", date: new Date().toISOString(), by: K.me()?.name, ref: v.reason + (v.note ? " · " + v.note : "") }); K.commit("Issued refund", `${p.guestName} · ${money2(v.amount)} · ${v.reason}`); UI.toast(`${money2(v.amount)} refunded to ${esc(p.guestName)}`, "ok"); K.refresh(); } }); });
    const g = qs && qs.get("g"); if (g) K.folio(g);
  };

  // ============================================================ PROMOTIONS
  const promoEditor = p => K.editor({ title: p ? p.code : "New promo code", sub: "Guests enter codes on their bill; staff can apply them from a folio.", wide: false,
    fields: [{ k: "code", l: "Code", req: true, ph: "SUMMER20" }, { k: "desc", l: "Description", req: true }, { k: "type", l: "Discount type", t: "select", o: [["percent", "Percentage off"], ["fixed", "Fixed amount off"]] }, { k: "value", l: "Value", t: "number", min: 1, req: true }, { k: "applies", l: "Applies to", t: "select", o: [["all", "Rooms and restaurant"], ["rooms", "Room charges only"], ["food", "Restaurant only"]] },
      { k: "expires", l: "Expires", t: "date" }, { k: "max", l: "Usage limit", t: "number", min: 0, hint: "0 means unlimited" }, { k: "active", l: "Active", t: "switch" }],
    vals: p || { type: "percent", value: 10, applies: "all", max: 0, active: true, expires: U().iso(U().addDays(U().today(), 30)) },
    del: p ? { label: "Delete code", run: () => { db().promos = db().promos.filter(x => x !== p); K.commit("Deleted promo", p.code); K.refresh(); } } : null,
    save(v) { v.code = v.code.toUpperCase().replace(/\s+/g, ""); if (v.type === "percent" && v.value > 100) return "A percentage can't be more than 100."; if (db().promos.some(x => x !== p && x.code === v.code)) return "That code already exists.";
      if (p) Object.assign(p, v); else db().promos.unshift({ ...v, uses: 0 }); K.commit(p ? "Updated promo" : "Created promo", `${v.code} · ${v.type === "percent" ? v.value + "%" : money(v.value)} off`); UI.toast(`${v.code} saved`, "ok"); K.refresh(); } });
  D.promotions = () => {
    const P = db().promos, t = K.today(), given = Math.abs(K.sum(db().adjustments.filter(a => a.promo), a => a.amount));
    const state = p => !p.active ? ["Paused", "b-gray"] : p.expires && p.expires < t ? ["Expired", "b-bad"] : p.max && p.uses >= p.max ? ["Limit reached", "b-warn"] : ["Live", "b-ok"];
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-ticket-perforated"></i>Live codes</span><span class="v">${P.filter(p => state(p)[0] === "Live").length}</span></div><div class="stat"><span class="k"><i class="bi bi-people"></i>Redemptions</span><span class="v">${K.sum(P, p => p.uses)}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-percent"></i>Discount given (bills)</span><span class="v">${money(Math.round(given))}</span></div><div class="stat"><span class="k"><i class="bi bi-hourglass-bottom"></i>Expiring in 7 days</span><span class="v">${P.filter(p => p.active && p.expires >= t && p.expires <= U().iso(U().addDays(U().today(), 7))).length}</span></div></div>
    <div class="box"><div class="box-h"><h3>Promo codes</h3><button class="btn btn-primary btn-sm" id="pc-new"><i class="bi bi-plus-lg"></i>New code</button></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Code</th><th>Offer</th><th>Applies to</th><th class="r">Used</th><th>Expires</th><th>Status</th><th>Active</th><th></th></tr></thead><tbody>
    ${P.map((p, i) => { const s = state(p); return `<tr><td><span class="code">${esc(p.code)}</span></td><td><b style="font-weight:600">${p.type === "percent" ? p.value + "% off" : money(p.value) + " off"}</b><div class="subtle">${esc(p.desc)}</div></td><td class="subtle">${({ all: "Rooms + restaurant", rooms: "Rooms", food: "Restaurant" })[p.applies]}</td><td class="r">${p.uses}${p.max ? " / " + p.max : ""}</td><td class="subtle">${p.expires ? UI.date(p.expires, { month: "short", day: "numeric", year: "numeric" }) : "Never"}</td><td><span class="badge ${s[1]}">${s[0]}</span></td><td>${K.sw(`data-pa="${i}"`, p.active, "Active")}</td><td class="r"><button class="icon-btn" data-pe="${i}" aria-label="Edit ${esc(p.code)}"><i class="bi bi-pencil-square"></i></button></td></tr>`; }).join("") || K.emptyRow(8, "No promo codes yet.")}</tbody></table></div></div>`;
  };
  D.mount_promotions = root => {
    root.querySelector("#pc-new").onclick = () => promoEditor(null);
    root.querySelectorAll("[data-pe]").forEach(b => b.onclick = () => promoEditor(db().promos[+b.dataset.pe]));
    root.querySelectorAll("[data-pa]").forEach(i => i.onchange = () => { const p = db().promos[+i.dataset.pa]; p.active = i.checked; K.commit(i.checked ? "Activated promo" : "Paused promo", p.code); K.refresh(); });
  };

  // ============================================================ REPORTS
  D.reports = () => {
    const st = K.st("reports", { days: 30 }), h = db().history.slice(-st.days), units = db().units.length;
    const room = K.sum(h, x => x.roomRevenue), food = K.sum(h, x => x.restRevenue), occ = K.sum(h, x => x.occupancy) / h.length, sold = K.sum(h, x => x.occupancy * units);
    const half = Math.floor(h.length / 2), a = h.slice(0, half), b2 = h.slice(half), trend = (K.sum(b2, x => x.roomRevenue + x.restRevenue) / b2.length) / (K.sum(a, x => x.roomRevenue + x.restRevenue) / a.length) - 1;
    const sales = Object.entries(db().sales).map(([id, s]) => ({ d: Store.dish(id), n: K.sum(s.slice(-Math.min(st.days, 14))) })).filter(x => x.d).sort((x, y) => y.n - x.n);
    const B = db().bookings.filter(x => x.status !== "Cancelled"), src = {}; B.forEach(x => src[x.source || "Website"] = (src[x.source || "Website"] || 0) + 1);
    const modes = {}; db().orders.filter(o => o.status !== "Cancelled").forEach(o => modes[o.mode] = (modes[o.mode] || 0) + Store.orderTotal(o));
    const pm = {}; db().payments.filter(p => p.type === "Payment").forEach(p => pm[p.method] = (pm[p.method] || 0) + p.amount);
    const share = (obj, fmt) => { const tot = K.sum(Object.values(obj)) || 1; return Object.entries(obj).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="share"><span>${esc(k)}</span><span class="stock"><span style="width:${v / tot * 100}%;background:var(--blue)"></span></span><span class="num">${fmt(v)}</span></div>`).join(""); };
    const canc = db().bookings.filter(x => x.status === "Cancelled").length / Math.max(1, db().bookings.length);
    return `<div class="row" style="justify-content:space-between">${K.seg("rp-d", [[7, "Last 7 days"], [14, "Last 14 days"], [30, "Last 30 days"]], st.days)}<div class="row"><button class="btn btn-ghost btn-sm" id="rp-print"><i class="bi bi-printer"></i>Print</button><button class="btn btn-primary btn-sm" id="rp-csv"><i class="bi bi-download"></i>Daily report CSV</button></div></div>
    <div class="stats stats6"><div class="stat"><span class="k"><i class="bi bi-cash-stack"></i>Total revenue</span><span class="v">${money(Math.round(room + food))}</span><span class="d ${trend >= 0 ? "up" : "down"}"><i class="bi ${trend >= 0 ? "bi-arrow-up-right" : "bi-arrow-down-right"}"></i>${Math.abs(trend * 100).toFixed(1)}% second half vs first</span></div>
      <div class="stat"><span class="k"><i class="bi bi-door-open"></i>Rooms revenue</span><span class="v">${money(Math.round(room))}</span><span class="d subtle">${Math.round(room / (room + food) * 100)}% of total</span></div>
      <div class="stat"><span class="k"><i class="bi bi-cup-hot"></i>Restaurant revenue</span><span class="v">${money(Math.round(food))}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-pie-chart"></i>Avg occupancy</span><span class="v">${Math.round(occ * 100)}%</span><span class="d subtle">${Math.round(sold)} room nights sold</span></div>
      <div class="stat"><span class="k"><i class="bi bi-tag"></i>ADR</span><span class="v">${money2(room / Math.max(1, sold))}</span><span class="d subtle">Average daily rate</span></div>
      <div class="stat"><span class="k"><i class="bi bi-graph-up"></i>RevPAR</span><span class="v">${money2(room / (units * h.length))}</span><span class="d subtle">Revenue per available room</span></div></div>
    <div class="box"><div class="box-h"><h3>Revenue and occupancy by day</h3><span class="subtle">Bars: revenue · line: occupancy</span></div><div class="chart-box" style="height:300px"><canvas id="c-rp"></canvas></div></div>
    <div class="cards2"><div class="box"><div class="box-h"><h3>Top dishes</h3><span class="subtle">Portions sold, last ${Math.min(st.days, 14)} days</span></div>${sales.slice(0, 8).map((x, i) => `<div class="share"><span>${i + 1}. ${esc(x.d.name)}</span><span class="stock"><span style="width:${x.n / sales[0].n * 100}%;background:var(--gold)"></span></span><span class="num">${x.n}</span></div>`).join("")}</div>
      <div class="box"><div class="box-h"><h3>Booking sources</h3><span class="subtle">Cancellation rate ${Math.round(canc * 100)}%</span></div>${share(src, v => v + " bookings")}<div class="box-h" style="margin-top:18px"><h3>Restaurant sales by type</h3></div>${share(modes, v => money(Math.round(v)))}<div class="box-h" style="margin-top:18px"><h3>Payment methods</h3></div>${share(pm, v => money(Math.round(v)))}</div></div>
    <div class="box"><div class="box-h"><h3>Exports</h3><span class="subtle">CSV files open in Excel, Numbers and Google Sheets</span></div><div class="exports">${[["bookings", "bi-calendar3", "Bookings"], ["orders", "bi-receipt", "Orders"], ["guests", "bi-people", "Guests"], ["payments", "bi-wallet2", "Payments"], ["stock", "bi-box-seam", "Stock"], ["reviews", "bi-chat-square-text", "Reviews"], ["audit", "bi-clock-history", "Audit log"]].map(([k, i, l]) => `<button class="exp" data-exp="${k}"><i class="bi ${i}"></i><b>${l}</b><span class="subtle">.csv</span></button>`).join("")}</div></div>`;
  };
  D.mount_reports = root => {
    const st = K.st("reports", {}), h = db().history.slice(-st.days);
    K.bindSeg(root, "rp-d", v => { st.days = +v; K.refresh(); });
    D.chart(root.querySelector("#c-rp"), { data: { labels: h.map(x => UI.date(x.date, { month: "short", day: "numeric" })), datasets: [
      { type: "bar", label: "Rooms", data: h.map(x => x.roomRevenue), backgroundColor: D.C.blue, borderRadius: 4, stack: "r", yAxisID: "y", order: 2 },
      { type: "bar", label: "Restaurant", data: h.map(x => x.restRevenue), backgroundColor: D.C.gold, borderRadius: 4, stack: "r", yAxisID: "y", order: 2 },
      { type: "line", label: "Occupancy", data: h.map(x => Math.round(x.occupancy * 100)), borderColor: D.C.ok, pointRadius: 0, borderWidth: 2, tension: .35, yAxisID: "y1", order: 1 }] },
      options: D.baseOpts({ plugins: { legend: { display: true, position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } } }, scales: { x: { stacked: true, grid: { display: false }, ticks: { maxTicksLimit: 10 } }, y: { stacked: true, ticks: { callback: v => "$" + v / 1000 + "k" }, grid: { color: D.C.grid } }, y1: { position: "right", min: 0, max: 100, grid: { display: false }, ticks: { callback: v => v + "%" } } } }) });
    root.querySelector("#rp-print").onclick = () => window.print();
    root.querySelector("#rp-csv").onclick = () => K.csv(`daily-report-${st.days}d.csv`, [["Date", "Occupancy %", "Rooms sold", "Room revenue", "Restaurant revenue", "Total", "ADR"], ...h.map(x => { const s = Math.round(x.occupancy * db().units.length); return [x.date, Math.round(x.occupancy * 100), s, x.roomRevenue, x.restRevenue, x.roomRevenue + x.restRevenue, (x.roomRevenue / Math.max(1, s)).toFixed(2)]; })]);
    const X = {
      bookings: () => K.csv("bookings.csv", [["Ref", "Guest", "Room type", "Room", "Check-in", "Check-out", "Rate", "Status", "Source", "Paid"], ...db().bookings.map(b => [b.id, b.guestName, Store.room(b.roomId)?.name, b.roomNo, b.checkIn, b.checkOut, b.rate, b.status, b.source, b.paid])]),
      orders: () => K.csv("orders.csv", [["Order", "Created", "Guest", "Type", "Items", "Total", "Status", "Paid"], ...db().orders.map(o => [o.id, o.created, o.guestName, o.mode, o.items.map(i => `${i.qty}x ${Store.dish(i.id)?.name}`).join("; "), Store.orderTotal(o).toFixed(2), o.status, o.paid])]),
      guests: () => K.csv("guests.csv", [["Name", "Email", "Stays", "Nights", "Spend", "Balance"], ...K.guests().map(g => [g.name, g.email, g.stays.length, g.nights, g.spend.toFixed(2), g.balance])]),
      payments: () => K.csv("payments.csv", [["Ref", "Date", "Guest", "Type", "Method", "Amount", "By"], ...db().payments.map(p => [p.id, p.date, p.guestName, p.type, p.method, p.amount, p.by])]),
      stock: () => K.csv("stock.csv", [["Item", "Unit", "Stock", "Par", "Cost"], ...db().inventory.map(i => [i.name, i.unit, i.stock, i.par, i.cost])]),
      reviews: () => K.csv("reviews.csv", [["Date", "Guest", "Stars", "About", "Sentiment", "Review", "Reply"], ...db().reviews.map(r => [r.date, r.name, r.stars, r.about, r.sentiment?.label, r.text, r.reply || ""])]),
      audit: () => K.csv("audit-log.csv", [["When", "Staff", "Role", "Action", "Detail"], ...db().audit.map(a => [a.at, a.by, a.role, a.action, a.detail])])
    };
    root.querySelectorAll("[data-exp]").forEach(b => b.onclick = () => X[b.dataset.exp]());
  };
})();
