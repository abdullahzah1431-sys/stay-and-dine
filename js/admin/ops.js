/* Stay&Dine staff console — front office and restaurant operations:
   Bookings, Rooms & housekeeping, Guests (CRM), Orders & kitchen, Table reservations */
(function () {
  const D = window.Admin, K = window.AK;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const db = () => Store.db;
  const T = () => K.today();
  const roomName = id => Store.room(id)?.name || id;
  const STATUSES = ["Confirmed", "Checked in", "Checked out", "Cancelled", "No-show"];
  const SOURCES = ["Website", "Phone", "Walk-in", "Travel agent", "Corporate", "Email"];

  // ============================================================ BOOKINGS
  const bookingState = b => { const t = T(); if (b.status === "Confirmed" && b.checkIn === t) return "arrival"; if (b.status === "Checked in" && b.checkOut <= t) return "departure"; return ""; };

  K.bookingEditor = (b, preset = {}) => {
    const isNew = !b, cur = b || { guestName: "", userId: "", roomId: db().catalog.rooms.find(r => r.active !== false).id, checkIn: T(), checkOut: U().iso(U().addDays(U().today(), 2)), guests: 2, status: "Confirmed", source: "Phone", deposit: false, paid: false, requests: "", ...preset };
    if (isNew && !cur.rate) cur.rate = Store.roomPrice(Store.room(cur.roomId));
    const accounts = K.guests().filter(g => g.account).sort((a, c) => a.name.localeCompare(c.name));
    const fields = [
      { sec: "Guest" },
      { k: "guestName", l: "Guest name", req: true, ph: "Full name" },
      { k: "userId", l: "Linked guest account", t: "select", o: [["", "No online account"], ...accounts.map(g => [g.id, `${g.name} · ${g.email}`])], hint: "Linked bookings show in the guest's account and bill." },
      { k: "guests", l: "Guests", t: "number", min: 1, max: 8 },
      { k: "source", l: "Booking source", t: "select", o: SOURCES },
      { sec: "Stay" },
      { k: "roomId", l: "Room type", t: "select", o: db().catalog.rooms.map(r => [r.id, r.name + (r.active === false ? " (hidden)" : "")]) },
      { k: "roomNo", l: "Room number", t: "select", o: [[cur.roomNo || "", cur.roomNo || "Auto-assign"]] },
      { k: "checkIn", l: "Check-in", t: "date", req: true },
      { k: "checkOut", l: "Check-out", t: "date", req: true },
      { k: "rate", l: "Nightly rate", t: "money", min: 0, req: true },
      { k: "status", l: "Status", t: "select", o: STATUSES },
      { k: "deposit", l: "Deposit received", t: "switch" },
      { k: "paid", l: "Settled (paid)", t: "switch" },
      { k: "requests", l: "Special requests", t: "textarea", ph: "Airport pickup, high floor, crib…" }
    ];
    const total = `<div class="note" id="bk-total" style="margin-top:-4px"></div>`;
    K.editor({ title: isNew ? "New booking" : `Booking ${b.id}`, sub: isNew ? "Create a reservation for a phone, walk-in or agent booking." : `Created ${UI.date(b.created, { month: "short", day: "numeric", year: "numeric" })} · ${esc(b.source || "Website")}`,
      fields, vals: cur, extra: total, saveLabel: isNew ? "Create booking" : "Save booking",
      del: isNew ? null : { label: "Delete booking", title: "Delete this booking?", text: "It will be removed from reports and the guest's bill. To keep a record, cancel it instead.", run: () => { if (K.live()) return K.api("DELETE", `/api/admin/bookings/${encodeURIComponent(b.id)}`, null, () => UI.toast("Booking deleted")); db().bookings = db().bookings.filter(x => x.id !== b.id); K.commit("Deleted booking", b.id + " · " + b.guestName); UI.toast("Booking deleted"); K.refresh(); } },
      onMount(f) {
        const sel = f.querySelector("#f-roomNo"), rid = f.querySelector("#f-roomId"), ci = f.querySelector("#f-checkIn"), co = f.querySelector("#f-checkOut"), rate = f.querySelector("#f-rate"), gid = f.querySelector("#f-userId"), gname = f.querySelector("#f-guestName");
        const units = () => {
          const keep = sel.value, free = ci.value && co.value && co.value > ci.value ? Store.freeUnits(rid.value, ci.value, co.value, b?.id) : [];
          sel.innerHTML = `<option value="">Auto-assign (${free.length} free)</option>` + free.map(u => `<option value="${u.no}">Room ${u.no} · ${u.hk}</option>`).join("") + (b && b.roomId === rid.value && !free.some(u => u.no === b.roomNo) ? `<option value="${b.roomNo}">Room ${b.roomNo} (current)</option>` : "");
          sel.value = [...sel.options].some(o => o.value === keep) ? keep : (b && b.roomId === rid.value ? b.roomNo : "");
          const n = ci.value && co.value && co.value > ci.value ? U().nights(ci.value, co.value) : 0;
          f.querySelector("#bk-total").innerHTML = n ? `<i class="bi bi-calculator"></i><span>${n} night${n > 1 ? "s" : ""} × ${money(+rate.value || 0)} = <b>${money2(n * (+rate.value || 0))}</b> + ${Math.round(db().catalog.hotel.taxRate * 100)}% tax · ${free.length} room${free.length === 1 ? "" : "s"} of this type free for these dates</span>` : `<i class="bi bi-exclamation-circle"></i><span>Check-out must be after check-in.</span>`;
        };
        rid.onchange = () => { rate.value = Store.roomPrice(Store.room(rid.value)); units(); };
        [ci, co, rate].forEach(x => x.oninput = units);
        gid.onchange = () => { const g = accounts.find(x => x.id === gid.value); if (g && !gname.value) gname.value = g.name; };
        units();
      },
      save(v) {
        if (v.checkOut <= v.checkIn) return "Check-out must be after check-in.";
        if (K.live()) {   // the server assigns the room, checks for clashes and writes the audit log
          const data = { ...v, userId: v.userId || b?.userId || "" }; delete data.paid;   // settled only through Billing
          return isNew ? K.apiSave("POST", "/api/bookings", data, r => UI.toast(`Booking ${r.booking.id} created · Room ${r.booking.roomNo}`, "ok"))
            : K.apiSave("PATCH", `/api/bookings/${encodeURIComponent(b.id)}`, data, () => UI.toast(`Booking ${b.id} saved`, "ok"));
        }
        const no = v.roomNo || Store.assignUnit(v.roomId, v.checkIn, v.checkOut, b?.id);
        if (!no) return "No rooms of this type are free for those dates. Pick another type or change the dates.";
        const data = { ...v, roomNo: no, userId: v.userId || b?.userId || ("W" + Math.random().toString(36).slice(2, 7).toUpperCase()) };
        if (isNew) { const nb = Store.createBooking(data); K.commit("Created booking", `${nb.id} · ${nb.guestName} · Room ${no}`); UI.toast(`Booking ${nb.id} created · Room ${no}`, "ok"); }
        else { const prev = b.status; Object.assign(b, data); delete b.risk; if (prev !== b.status) unitAfterStatus(b, prev); K.commit("Updated booking", `${b.id} · ${b.status}`); UI.toast(`Booking ${b.id} saved`, "ok"); }
        K.refresh();
      } });
  };
  const unitAfterStatus = (b, prev) => { const u = db().units.find(x => x.no === b.roomNo); if (!u) return; if (b.status === "Checked out" && prev === "Checked in") { u.hk = "Dirty"; u.assignee = ""; } };
  K.checkIn = b => {
    const u = db().units.find(x => x.no === b.roomNo);
    const go = () => { if (K.live()) return K.api("POST", `/api/bookings/${encodeURIComponent(b.id)}/check-in`, null, () => UI.toast(`${esc(b.guestName)} checked in to Room ${b.roomNo}`, "ok")); b.status = "Checked in"; b.checkedInAt = new Date().toISOString(); K.commit("Checked in", `${b.guestName} · Room ${b.roomNo}`); UI.toast(`${esc(b.guestName)} checked in to Room ${b.roomNo}`, "ok"); K.refresh(); };
    if (u && (u.hk === "Dirty" || u.hk === "Out of order")) K.confirm(`Room ${b.roomNo} is ${u.hk.toLowerCase()}`, "Check the guest in anyway, or reassign the room from the booking first.", go, { label: "Check in anyway", danger: false }); else go();
  };
  K.checkOut = b => {
    const bal = Store.bill(b.userId).total;
    const go = () => { if (K.live()) return K.api("POST", `/api/bookings/${encodeURIComponent(b.id)}/check-out`, null, () => UI.toast(`Checked out. Room ${b.roomNo} sent to housekeeping.`, "ok")); b.status = "Checked out"; b.checkedOutAt = new Date().toISOString(); unitAfterStatus(b, "Checked in"); K.commit("Checked out", `${b.guestName} · Room ${b.roomNo}`); UI.toast(`Checked out. Room ${b.roomNo} sent to housekeeping.`, "ok"); K.refresh(); };
    if (bal > 0 && !b.paid) K.confirm(`${b.guestName} has ${money2(bal)} unpaid`, "Settle the folio in Billing first, or check out now and leave the balance open.", go, { label: "Check out with balance", danger: false }); else go();
  };

  D.bookings = () => {
    const st = K.st("bookings", { f: "all", risk: "all", q: "" }), t = T();
    const B = D.withRisk(), arr = B.filter(b => bookingState(b) === "arrival").length, dep = B.filter(b => b.status === "Checked in" && b.checkOut === t).length;
    const inh = B.filter(b => b.status === "Checked in").length, high = B.filter(b => b.status === "Confirmed" && b.risk.level === "High").length;
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-box-arrow-in-right"></i>Arrivals today</span><span class="v">${arr}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-house-door"></i>In house</span><span class="v">${inh}</span><span class="d subtle">${Math.round(inh / db().units.length * 100)}% of ${db().units.length} rooms</span></div>
      <div class="stat"><span class="k"><i class="bi bi-box-arrow-right"></i>Departures today</span><span class="v">${dep}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-shield-exclamation"></i>High-risk upcoming</span><span class="v">${high}</span><span class="d subtle">Cancellation model</span></div></div>
    <div class="box"><div class="box-h"><div class="row">${K.search("bk-q", "Search name, ref or room", st.q)}
        <select class="input sel-sm" id="bk-f" aria-label="Status">${[["all", "All bookings"], ["arrivals", "Arrivals today"], ["inhouse", "In house"], ["departures", "Departures today"], ["upcoming", "Upcoming"], ["Checked out", "Checked out"], ["Cancelled", "Cancelled"]].map(([v, l]) => `<option value="${v}" ${st.f === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        <select class="input sel-sm" id="bk-r" aria-label="Risk">${[["all", "Any risk"], ["High", "High risk"], ["Medium", "Medium risk"], ["Low", "Low risk"]].map(([v, l]) => `<option value="${v}" ${st.risk === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="row"><button class="btn btn-ghost btn-sm" id="bk-csv"><i class="bi bi-download"></i>Export</button><button class="btn btn-primary btn-sm" id="bk-new"><i class="bi bi-plus-lg"></i>New booking</button></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ref</th><th>Guest</th><th>Room</th><th>Stay</th><th class="r">Rate</th><th>Status</th><th>Risk</th><th class="r">Actions</th></tr></thead><tbody id="bk-rows"></tbody></table></div><div class="subtle" id="bk-count" style="padding:12px 10px 0"></div></div>`;
  };
  D.mount_bookings = (root, qs) => {
    const st = K.st("bookings", {}), t = T();
    const list = () => D.withRisk().filter(b => {
      const q = st.q.toLowerCase();
      if (q && !(b.id + " " + b.guestName + " " + b.roomNo + " " + (b.requests || "")).toLowerCase().includes(q)) return false;
      if (st.risk !== "all" && b.risk.level !== st.risk) return false;
      return st.f === "all" || (st.f === "arrivals" ? b.status === "Confirmed" && b.checkIn === t : st.f === "inhouse" ? b.status === "Checked in" : st.f === "departures" ? b.status === "Checked in" && b.checkOut === t : st.f === "upcoming" ? b.status === "Confirmed" && b.checkIn > t : b.status === st.f);
    }).sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    const draw = () => {
      const L = list();
      root.querySelector("#bk-rows").innerHTML = L.map(b => { const n = U().nights(b.checkIn, b.checkOut), s = bookingState(b);
        const act = b.status === "Confirmed" && b.checkIn <= t ? `<button class="btn btn-primary btn-sm" data-ci="${b.id}"><i class="bi bi-box-arrow-in-right"></i>Check in</button>` : b.status === "Checked in" ? `<button class="btn ${s === "departure" ? "btn-primary" : "btn-ghost"} btn-sm" data-co="${b.id}"><i class="bi bi-box-arrow-right"></i>Check out</button>` : "";
        return `<tr class="${s ? "hl" : ""}"><td class="subtle" style="white-space:nowrap">${b.id}<div style="font-size:.72rem">${esc(b.source || "")}</div></td><td><b style="font-weight:600">${esc(b.guestName)}</b><div class="subtle">${b.guests} guest${b.guests > 1 ? "s" : ""}${b.requests ? " · " + esc(b.requests) : ""}</div></td>
          <td>${esc(roomName(b.roomId))}<div class="subtle">Room ${b.roomNo}</div></td><td style="white-space:nowrap">${UI.date(b.checkIn, { month: "short", day: "numeric" })} – ${UI.date(b.checkOut, { month: "short", day: "numeric" })}<div class="subtle">${n} night${n > 1 ? "s" : ""}${s === "arrival" ? ' · <b style="color:var(--blue)">arrives today</b>' : s === "departure" ? ' · <b style="color:var(--gold-600)">leaves today</b>' : ""}</div></td>
          <td class="r">${money(b.rate)}<div class="subtle">${b.paid ? "Paid" : b.deposit ? "Deposit" : "Unpaid"}</div></td><td>${UI.statusBadge(b.status)}</td><td title="${esc((b.risk.reasons || []).join(" · "))}">${b.status === "Confirmed" ? `${UI.riskBadge(b.risk)} <span class="subtle num">${Math.round(b.risk.p * 100)}%</span>` : '<span class="subtle">—</span>'}</td>
          <td class="r"><div class="row" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap">${act}${b.status === "Confirmed" ? `<button class="icon-btn" data-cx="${b.id}" title="Cancel booking" aria-label="Cancel booking ${b.id}"><i class="bi bi-x-circle"></i></button>` : ""}<button class="icon-btn" data-ed="${b.id}" title="Edit" aria-label="Edit booking ${b.id}"><i class="bi bi-pencil-square"></i></button></div></td></tr>`; }).join("") || K.emptyRow(8, "No bookings match these filters.");
      root.querySelector("#bk-count").textContent = `${L.length} booking${L.length === 1 ? "" : "s"}`;
      const by = id => db().bookings.find(x => x.id === id);
      root.querySelectorAll("[data-ed]").forEach(x => x.onclick = () => K.bookingEditor(by(x.dataset.ed)));
      root.querySelectorAll("[data-ci]").forEach(x => x.onclick = () => K.checkIn(by(x.dataset.ci)));
      root.querySelectorAll("[data-co]").forEach(x => x.onclick = () => K.checkOut(by(x.dataset.co)));
      root.querySelectorAll("[data-cx]").forEach(x => x.onclick = () => { const b = by(x.dataset.cx); K.confirm(`Cancel ${b.id}?`, `${esc(b.guestName)} · ${esc(roomName(b.roomId))} · ${UI.date(b.checkIn)}. ${esc(db().catalog.hotel.cancellation || "")}`, () => { if (K.live()) return K.api("POST", `/api/bookings/${encodeURIComponent(b.id)}/cancel`, null, () => UI.toast(`${b.id} cancelled`)); b.status = "Cancelled"; K.commit("Cancelled booking", b.id + " · " + b.guestName); UI.toast(`${b.id} cancelled`); K.refresh(); }, { label: "Cancel booking" }); });
    };
    root.querySelector("#bk-q").oninput = e => { st.q = e.target.value; draw(); };
    root.querySelector("#bk-f").onchange = e => { st.f = e.target.value; draw(); };
    root.querySelector("#bk-r").onchange = e => { st.risk = e.target.value; draw(); };
    root.querySelector("#bk-new").onclick = () => K.bookingEditor(null);
    root.querySelector("#bk-csv").onclick = () => K.csv(`bookings-${T()}.csv`, [["Ref", "Guest", "Room type", "Room", "Check-in", "Check-out", "Nights", "Guests", "Rate", "Total", "Status", "Source", "Paid", "Risk", "Requests"],
      ...list().map(b => { const n = U().nights(b.checkIn, b.checkOut); return [b.id, b.guestName, roomName(b.roomId), b.roomNo, b.checkIn, b.checkOut, n, b.guests, b.rate, n * b.rate, b.status, b.source, b.paid ? "Yes" : "No", b.risk?.level, b.requests]; })]);
    draw(); Store.save();
    const open = qs && qs.get("b"); if (open) { const b = db().bookings.find(x => x.id === open); if (b) K.bookingEditor(b); }
  };

  // ============================================================ ROOMS & HOUSEKEEPING
  const unitState = u => {
    const t = T(), b = db().bookings.find(x => x.roomNo === u.no && (x.status === "Checked in" || (x.status === "Confirmed" && x.checkIn === t)));
    if (!b) return { occ: "Vacant", b: null };
    if (b.status === "Checked in") return { occ: b.checkOut <= t ? "Departing" : "Occupied", b };
    return { occ: "Arriving", b };
  };
  const hkStaff = () => db().users.filter(u => u.role === "admin" && !u.disabled && (u.staffRole === "Housekeeping")).map(u => u.name);   // real housekeeping staff from Staff & roles
  const unitEditor = u => {
    const s = unitState(u);
    K.editor({ title: `Room ${u.no}`, sub: `${esc(roomName(u.roomId))} · Floor ${u.floor} · ${s.occ}${s.b ? " · " + esc(s.b.guestName) : ""}`, wide: false,
      fields: [{ k: "hk", l: "Housekeeping status", t: "select", o: ["Clean", "Inspected", "Dirty", "Out of order"] }, { k: "assignee", l: "Assigned to", t: "select", o: [["", "Unassigned"], ...[...new Set(hkStaff())]] }, { k: "note", l: "Note / maintenance issue", t: "textarea", ph: "e.g. replace shower head, extra towels" }],
      vals: u, save(v) {
        if (v.hk === "Out of order" && s.b && s.occ !== "Vacant") return `A guest is ${s.occ.toLowerCase()} in this room. Move the booking before taking it out of order.`;
        Object.assign(u, v); K.commit("Room status", `Room ${u.no} → ${u.hk}${u.assignee ? " · " + u.assignee : ""}`); UI.toast(`Room ${u.no} marked ${u.hk}`, "ok"); K.refresh();
      } });
  };
  D.housekeeping = () => {
    const st = K.st("housekeeping", { floor: "all", hk: "all", view: "board" }), U2 = db().units;
    const c = k => U2.filter(u => u.hk === k).length, occ = U2.filter(u => ["Occupied", "Departing"].includes(unitState(u).occ)).length;
    const floors = [...new Set(U2.map(u => u.floor))].sort((a, b) => a - b);
    return `<div class="stats stats5"><div class="stat"><span class="k"><i class="bi bi-check2-circle" style="color:var(--success)"></i>Clean</span><span class="v">${c("Clean")}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-patch-check"></i>Inspected</span><span class="v">${c("Inspected")}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-bucket" style="color:var(--warn)"></i>Dirty</span><span class="v">${c("Dirty")}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-tools" style="color:var(--error)"></i>Out of order</span><span class="v">${c("Out of order")}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-person-fill"></i>Occupied</span><span class="v">${occ}</span><span class="d subtle">of ${U2.length} rooms</span></div></div>
    <div class="box"><div class="box-h"><div class="row">${K.seg("hk-view", [["board", '<i class="bi bi-grid-3x3-gap"></i>Board'], ["tasks", '<i class="bi bi-list-check"></i>Cleaning list']], st.view)}
        <select class="input sel-sm" id="hk-floor" aria-label="Floor"><option value="all">All floors</option>${floors.map(f => `<option value="${f}" ${String(st.floor) === String(f) ? "selected" : ""}>Floor ${f}</option>`).join("")}</select>
        <select class="input sel-sm" id="hk-st" aria-label="Status">${["all", "Clean", "Inspected", "Dirty", "Out of order"].map(v => `<option value="${v}" ${st.hk === v ? "selected" : ""}>${v === "all" ? "Any status" : v}</option>`).join("")}</select></div>
      <div class="row"><button class="btn btn-ghost btn-sm" id="hk-insp"><i class="bi bi-patch-check"></i>Inspected → Clean</button><button class="btn btn-primary btn-sm" id="hk-assign"><i class="bi bi-people"></i>Auto-assign dirty rooms</button></div></div>
      <div class="legend"><span><i class="lg occ"></i>Occupied</span><span><i class="lg arr"></i>Arriving today</span><span><i class="lg dep"></i>Departing today</span><span><i class="lg vac"></i>Vacant</span></div>
      <div id="hk-body"></div></div>`;
  };
  D.mount_housekeeping = root => {
    const st = K.st("housekeeping", {});
    const draw = () => {
      const L = db().units.filter(u => (st.floor === "all" || String(u.floor) === String(st.floor)) && (st.hk === "all" || u.hk === st.hk));
      const body = root.querySelector("#hk-body");
      if (st.view === "tasks") {
        const prio = u => { const s = unitState(u); return s.occ === "Arriving" ? 0 : s.occ === "Departing" ? 1 : s.occ === "Vacant" ? 2 : 3; };
        const tasks = L.filter(u => u.hk === "Dirty" || u.hk === "Out of order").sort((a, b) => prio(a) - prio(b));
        body.innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Room</th><th>Type</th><th>Status</th><th>Occupancy</th><th>Priority</th><th>Assigned to</th><th>Note</th><th class="r"></th></tr></thead><tbody>${tasks.map(u => { const s = unitState(u), p = prio(u);
          return `<tr><td><b>${u.no}</b></td><td class="subtle">${esc(roomName(u.roomId))}</td><td>${K.hk(u.hk)}</td><td>${s.occ}${s.b ? `<div class="subtle">${esc(s.b.guestName)}</div>` : ""}</td><td>${p === 0 ? '<span class="badge b-bad">Urgent · arrival</span>' : p === 1 ? '<span class="badge b-warn">After departure</span>' : '<span class="badge b-gray">Normal</span>'}</td>
          <td><select class="status-sel" data-as="${u.no}" aria-label="Assign room ${u.no}"><option value="">Unassigned</option>${[...new Set(hkStaff())].map(n => `<option ${u.assignee === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></td><td class="subtle">${esc(u.note || "")}</td>
          <td class="r">${u.hk === "Dirty" ? `<button class="btn btn-primary btn-sm" data-clean="${u.no}"><i class="bi bi-check2"></i>Mark clean</button>` : `<button class="btn btn-ghost btn-sm" data-fix="${u.no}"><i class="bi bi-wrench"></i>Back in service</button>`}</td></tr>`; }).join("") || K.emptyRow(8, "No rooms need cleaning. Nice work.")}</tbody></table></div>`;
      } else {
        const floors = [...new Set(L.map(u => u.floor))].sort((a, b) => a - b);
        body.innerHTML = floors.map(f => `<div class="floor"><div class="floor-h">Floor ${f}<span class="subtle">${L.filter(u => u.floor === f).length} rooms</span></div><div class="units">${L.filter(u => u.floor === f).map(u => { const s = unitState(u);
          return `<button class="unit hk-${u.hk.replace(/ /g, "").toLowerCase()} occ-${s.occ.toLowerCase()}" data-unit="${u.no}" title="${esc(roomName(u.roomId))} · ${u.hk} · ${s.occ}${u.note ? " · " + esc(u.note) : ""}"><b>${u.no}</b><span class="t">${esc(roomName(u.roomId).split(" ")[0])}</span><span class="h">${u.hk === "Out of order" ? '<i class="bi bi-tools"></i>OOO' : u.hk}</span>${s.b ? `<span class="g">${esc(s.b.guestName.split(" ")[0])}</span>` : ""}${u.assignee ? `<span class="as" title="${esc(u.assignee)}">${UI.initials(u.assignee)}</span>` : ""}</button>`; }).join("")}</div></div>`).join("") || K.empty("No rooms match these filters.");
      }
      body.querySelectorAll("[data-unit]").forEach(x => x.onclick = () => unitEditor(db().units.find(u => u.no === x.dataset.unit)));
      body.querySelectorAll("[data-clean]").forEach(x => x.onclick = () => { const u = db().units.find(y => y.no === x.dataset.clean); u.hk = "Clean"; u.assignee = ""; K.commit("Room status", `Room ${u.no} → Clean`); UI.toast(`Room ${u.no} is clean`, "ok"); K.refresh(); });
      body.querySelectorAll("[data-fix]").forEach(x => x.onclick = () => { const u = db().units.find(y => y.no === x.dataset.fix); u.hk = "Dirty"; u.note = ""; K.commit("Room back in service", `Room ${u.no}`); UI.toast(`Room ${u.no} back in service, needs cleaning`, "ok"); K.refresh(); });
      body.querySelectorAll("[data-as]").forEach(x => x.onchange = () => { const u = db().units.find(y => y.no === x.dataset.as); u.assignee = x.value; K.commit("Assigned room", `Room ${u.no} → ${x.value || "unassigned"}`); UI.toast(`Room ${u.no} ${x.value ? "assigned to " + esc(x.value) : "unassigned"}`, "ok"); });
    };
    K.bindSeg(root, "hk-view", v => { st.view = v; draw(); });
    root.querySelector("#hk-floor").onchange = e => { st.floor = e.target.value; draw(); };
    root.querySelector("#hk-st").onchange = e => { st.hk = e.target.value; draw(); };
    root.querySelector("#hk-insp").onclick = () => { const L = db().units.filter(u => u.hk === "Inspected"); L.forEach(u => u.hk = "Clean"); K.commit("Bulk status", `${L.length} inspected rooms → Clean`); UI.toast(`${L.length} rooms released as clean`, "ok"); K.refresh(); };
    root.querySelector("#hk-assign").onclick = () => { const staff = [...new Set(hkStaff())]; if (!staff.length) { UI.toast("Add a Housekeeping staff member in Staff & roles first", "bad"); return; } const L = db().units.filter(u => u.hk === "Dirty" && !u.assignee); L.forEach((u, i) => u.assignee = staff[i % staff.length]); K.commit("Auto-assigned rooms", `${L.length} dirty rooms across ${staff.length} attendants`); UI.toast(L.length ? `${L.length} rooms assigned across ${staff.length} attendants` : "Every dirty room already has someone assigned", "ok"); K.refresh(); };
    draw();
  };

  // ============================================================ GUESTS (CRM)
  const guestProfile = g => {
    const meta = db().guestMeta[g.id] || (db().guestMeta[g.id] = {}), acct = db().users.find(u => u.id === g.id);
    const m = UI.modal(`<div class="stack" style="gap:18px"><div class="row" style="gap:14px;flex-wrap:nowrap"><span class="avatar" style="width:52px;height:52px;font-size:1.05rem;background:var(--blue);color:#fff">${UI.initials(g.name)}</span>
        <div style="min-width:0"><h2>${esc(g.name)} ${meta.vip ? '<span class="badge b-ai"><i class="bi bi-gem"></i>VIP</span>' : ""}${meta.blocked ? ' <span class="badge b-bad">Do not rebook</span>' : ""}</h2><div class="subtle">${g.account ? "Online account · " + esc(g.email) : "No online account"}${g.inHouse ? ` · <b style="color:var(--success)">In house, Room ${g.inHouse.roomNo}</b>` : ""}</div></div></div>
      <div class="stats" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div class="stat"><span class="k">Stays</span><span class="v">${g.stays.filter(b => b.status !== "Cancelled").length}</span></div><div class="stat"><span class="k">Nights</span><span class="v">${g.nights}</span></div><div class="stat"><span class="k">Lifetime spend</span><span class="v">${money(Math.round(g.spend))}</span></div><div class="stat"><span class="k">Balance due</span><span class="v" style="${g.balance ? "color:var(--error)" : ""}">${money2(g.balance)}</span></div></div>
      <form class="stack" id="gp-form" style="gap:14px">${K.form([{ k: "phone", l: "Phone", t: "tel" }, { k: "email", l: "Contact email", t: "email" }, { k: "diet", l: "Dietary preference", t: "select", o: [["any", "No preference"], ["veg", "Vegetarian"], ["vegan", "Vegan"], ["halal", "Halal"], ["gluten", "Gluten-free"]] }, { k: "lang", l: "Language", t: "select", o: ["English", "Spanish", "French", "Arabic", "Japanese", "German"] },
        { k: "tags", l: "Tags", t: "multi", o: ["Returning", "Corporate", "Anniversary", "Honeymoon", "Family", "Influencer", "Accessibility needs", "Late arrival"] }, { k: "vip", l: "VIP guest", t: "switch" }, { k: "blocked", l: "Do not rebook", t: "switch" }, { k: "notes", l: "Staff notes (private)", t: "textarea", ph: "Preferences, allergies, past issues…" }],
        { phone: meta.phone, email: meta.email || g.email, diet: acct?.diet || meta.diet || "any", lang: meta.lang || "English", tags: meta.tags || [], vip: meta.vip, blocked: meta.blocked, notes: meta.notes })}
        <div class="row"><button class="btn btn-primary" type="submit"><i class="bi bi-check2"></i>Save profile</button><button type="button" class="btn btn-ghost" id="gp-book"><i class="bi bi-calendar-plus"></i>New booking</button>${g.balance ? `<a class="btn btn-ghost" href="#/admin/billing?g=${g.id}"><i class="bi bi-wallet2"></i>Open folio</a>` : ""}
        ${acct ? `<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" id="gp-pass"><i class="bi bi-key"></i>Reset password</button><button type="button" class="btn btn-danger btn-sm" id="gp-dis">${acct.disabled ? "Enable account" : "Disable account"}</button>` : ""}</div></form>
      <div><h3 style="font-size:1rem;margin-bottom:8px">Stay history</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ref</th><th>Room</th><th>Dates</th><th>Status</th><th class="r">Room total</th></tr></thead><tbody>${g.stays.sort((a, b) => b.checkIn.localeCompare(a.checkIn)).map(b => `<tr><td class="subtle">${b.id}</td><td>${esc(roomName(b.roomId))} · ${b.roomNo}</td><td>${UI.date(b.checkIn, { month: "short", day: "numeric" })} – ${UI.date(b.checkOut, { month: "short", day: "numeric", year: "numeric" })}</td><td>${UI.statusBadge(b.status)}</td><td class="r">${money2(U().nights(b.checkIn, b.checkOut) * b.rate)}</td></tr>`).join("") || K.emptyRow(5, "No stays yet")}</tbody></table></div></div>
      <div class="cards2"><div><h3 style="font-size:1rem;margin-bottom:8px">Orders (${g.orders.length})</h3>${g.orders.slice(-6).reverse().map(o => `<div class="alert-row" style="grid-template-columns:1fr auto"><div><b style="font-size:.88rem">${o.items.map(it => `${it.qty}× ${esc(Store.dish(it.id)?.name || it.id)}`).join(", ")}</b><div class="subtle">${o.mode} · ${K.dt(o.created)}</div></div><span class="num">${money2(Store.orderTotal(o))}</span></div>`).join("") || '<p class="muted">No orders</p>'}</div>
        <div><h3 style="font-size:1rem;margin-bottom:8px">Reviews (${g.reviews.length})</h3>${g.reviews.map(r => `<div class="alert-row" style="grid-template-columns:1fr auto"><div style="font-size:.88rem">${esc(r.text)}</div><span style="color:var(--gold)">${UI.stars(r.stars)}</span></div>`).join("") || '<p class="muted">No reviews</p>'}</div></div></div>`, { wide: true });
    const f = m.el.querySelector("#gp-form"); K.bindForm(f);
    const flds = [{ k: "phone" }, { k: "email" }, { k: "diet" }, { k: "lang" }, { k: "tags", t: "multi" }, { k: "vip", t: "switch" }, { k: "blocked", t: "switch" }, { k: "notes" }];
    f.onsubmit = e => { e.preventDefault(); const v = K.read(f, flds); Object.assign(meta, v); if (acct) acct.diet = v.diet; K.commit("Updated guest profile", g.name); UI.toast("Guest profile saved", "ok"); m.close(); K.refresh(); };
    f.querySelector("#gp-book").onclick = () => { m.close(); K.bookingEditor(null, { guestName: g.name, userId: g.account ? g.id : "" }); };
    f.querySelector("#gp-pass")?.addEventListener("click", () => { if (K.live()) return K.api("POST", `/api/admin/users/${encodeURIComponent(acct.id)}/reset-password`, {}, r => UI.toast(`Temporary password for ${esc(g.name)}: <b>${esc(r.password)}</b>`, "ok")); const np = "Temp" + Math.floor(1000 + Math.random() * 9000); acct.password = np; K.commit("Reset guest password", g.name); UI.toast(`Temporary password for ${esc(g.name)}: <b>${np}</b>`, "ok"); });
    f.querySelector("#gp-dis")?.addEventListener("click", () => { if (K.live()) { m.close(); return K.api("POST", `/api/admin/users/${encodeURIComponent(acct.id)}/disabled`, { disabled: !acct.disabled }, r => UI.toast(r.disabled ? "Account disabled" : "Account enabled", "ok")); } acct.disabled = !acct.disabled; K.commit(acct.disabled ? "Disabled guest account" : "Enabled guest account", g.name); UI.toast(acct.disabled ? "Account disabled" : "Account enabled", "ok"); m.close(); K.refresh(); });
  };
  D.guests = () => {
    const st = K.st("guests", { f: "all", q: "", sort: "spend" }), G = K.guests();
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-people"></i>Guests on record</span><span class="v">${G.length}</span><span class="d subtle">${G.filter(g => g.account).length} with online accounts</span></div>
      <div class="stat"><span class="k"><i class="bi bi-house-door"></i>In house</span><span class="v">${G.filter(g => g.inHouse).length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-gem"></i>VIP</span><span class="v">${G.filter(g => g.meta.vip).length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-wallet2"></i>Open balances</span><span class="v">${money(Math.round(K.sum(G, g => g.balance)))}</span><span class="d subtle">${G.filter(g => g.balance > 0).length} guests</span></div></div>
    <div class="box"><div class="box-h"><div class="row">${K.search("gu-q", "Search name or email", st.q)}${K.seg("gu-f", [["all", "All"], ["inhouse", "In house"], ["vip", "VIP"], ["balance", "With balance"], ["accounts", "Online accounts"]], st.f)}
        <select class="input sel-sm" id="gu-sort" aria-label="Sort">${[["spend", "Top spenders"], ["recent", "Most recent"], ["name", "Name A–Z"], ["stays", "Most stays"]].map(([v, l]) => `<option value="${v}" ${st.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="row"><button class="btn btn-ghost btn-sm" id="gu-csv"><i class="bi bi-download"></i>Export</button><button class="btn btn-primary btn-sm" id="gu-new"><i class="bi bi-person-plus"></i>Add guest</button></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Guest</th><th>Contact</th><th class="r">Stays</th><th class="r">Spend</th><th>Last visit</th><th>Tags</th><th class="r">Balance</th><th></th></tr></thead><tbody id="gu-rows"></tbody></table></div></div>`;
  };
  D.mount_guests = (root, qs) => {
    const st = K.st("guests", {});
    const list = () => { const q = st.q.toLowerCase();
      return K.guests().filter(g => (!q || (g.name + " " + g.email).toLowerCase().includes(q)) && (st.f === "all" || (st.f === "inhouse" ? g.inHouse : st.f === "vip" ? g.meta.vip : st.f === "balance" ? g.balance > 0 : g.account)))
        .sort((a, b) => st.sort === "name" ? a.name.localeCompare(b.name) : st.sort === "recent" ? b.last.localeCompare(a.last) : st.sort === "stays" ? b.stays.length - a.stays.length : b.spend - a.spend); };
    const draw = () => {
      root.querySelector("#gu-rows").innerHTML = list().map(g => `<tr data-g="${g.id}" class="click"><td><div class="row" style="gap:10px;flex-wrap:nowrap">${K.avatar(g.name)}<div><b style="font-weight:600">${esc(g.name)}</b> ${g.meta.vip ? '<i class="bi bi-gem" style="color:var(--gold)" title="VIP"></i>' : ""}<div class="subtle">${g.inHouse ? `<span style="color:var(--success)">● In house · Room ${g.inHouse.roomNo}</span>` : g.account ? "Online account" : "Front-desk record"}</div></div></div></td>
        <td class="subtle">${esc(g.email || "—")}<div>${esc(g.phone || "")}</div></td><td class="r">${g.stays.filter(b => b.status !== "Cancelled").length}<div class="subtle">${g.nights} nights</div></td><td class="r"><b>${money(Math.round(g.spend))}</b></td><td class="subtle">${g.last ? UI.date(g.last, { month: "short", day: "numeric", year: "numeric" }) : "—"}</td>
        <td>${(g.meta.tags || []).slice(0, 2).map(t => `<span class="badge b-gray">${esc(t)}</span>`).join(" ")}</td><td class="r" style="${g.balance ? "color:var(--error);font-weight:600" : ""}">${g.balance ? money2(g.balance) : "—"}</td><td class="r"><button class="btn btn-ghost btn-sm" data-view="${g.id}">View</button></td></tr>`).join("") || K.emptyRow(8, "No guests match.");
      root.querySelectorAll("[data-g]").forEach(r => r.onclick = () => guestProfile(K.guests().find(g => g.id === r.dataset.g)));
    };
    root.querySelector("#gu-q").oninput = e => { st.q = e.target.value; draw(); };
    K.bindSeg(root, "gu-f", v => { st.f = v; draw(); });
    root.querySelector("#gu-sort").onchange = e => { st.sort = e.target.value; draw(); };
    root.querySelector("#gu-csv").onclick = () => K.csv(`guests-${T()}.csv`, [["Name", "Email", "Phone", "Stays", "Nights", "Lifetime spend", "Last visit", "VIP", "Tags", "Balance"], ...list().map(g => [g.name, g.email, g.phone, g.stays.length, g.nights, g.spend.toFixed(2), g.last, g.meta.vip ? "Yes" : "", (g.meta.tags || []).join("; "), g.balance])]);
    root.querySelector("#gu-new").onclick = () => K.editor({ title: "Add guest", sub: "Creates a guest account they can log in with on the website.", wide: false,
      fields: [{ k: "name", l: "Full name", req: true }, { k: "email", l: "Email", t: "email", req: true }, { k: "phone", l: "Phone", t: "tel" }, { k: "password", l: "Temporary password", hint: "Share this with the guest. Leave blank to generate one." }, { k: "vip", l: "VIP guest", t: "switch" }],
      save(v) {
        if (!/^\S+@\S+\.\S+$/.test(v.email)) return "Enter a valid email address.";
        if (db().users.some(u => u.email.toLowerCase() === v.email.toLowerCase())) return "A guest with this email already exists.";
        if (K.live()) return K.apiSave("POST", "/api/admin/guests", v, r => UI.toast(`${esc(v.name)} added. Temporary password: <b>${esc(r.password)}</b>`, "ok"));
        const pw = v.password || "Welcome" + Math.floor(100 + Math.random() * 900), id = U().uid("U");
        db().users.push({ id, name: v.name, email: v.email, password: pw, role: "guest", diet: "any", joined: T() });
        db().guestMeta[id] = { phone: v.phone, vip: v.vip, tags: [] };
        K.commit("Added guest", v.name + " · " + v.email); UI.toast(`${esc(v.name)} added. Temporary password: <b>${esc(pw)}</b>`, "ok"); K.refresh();
      } });
    draw();
    const open = qs && qs.get("g"); if (open) { const g = K.guests().find(x => x.id === open); if (g) guestProfile(g); }
  };

  // ============================================================ ORDERS & KITCHEN
  const FLOW = ["Received", "Preparing", "Ready", "Delivered"];
  const NEXT = { Received: ["Preparing", "Start preparing", "bi-fire"], Preparing: ["Ready", "Mark ready", "bi-bell"], Ready: ["Delivered", "Delivered", "bi-check2-all"] };
  const setStatus = (o, s) => { if (K.live()) { o.status = s; return K.api("PATCH", `/api/orders/${encodeURIComponent(o.id)}`, { status: s }); } o.status = s; o[s.toLowerCase() + "At"] = new Date().toISOString(); K.commit("Order status", `${o.id} → ${s}`); };
  K.newOrder = () => {
    const inHouse = db().bookings.filter(b => b.status === "Checked in");
    const dishes = db().catalog.dishes.filter(d => d.active !== false);
    const m = UI.modal(`<form class="stack" id="no-f" style="gap:16px" novalidate><div><h2>New order</h2><p class="muted">For walk-ins, phone orders and room service taken by staff.</p></div>
      <div class="form-grid"><div class="field"><label for="no-guest">Guest</label><select class="input" id="no-guest"><option value="">Walk-in / not staying</option>${inHouse.map(b => `<option value="${b.id}">${esc(b.guestName)} · Room ${b.roomNo}</option>`).join("")}</select></div>
        <div class="field"><label for="no-name">Name on order</label><input class="input" id="no-name" placeholder="Walk-in guest"></div>
        <div class="field"><label for="no-mode">Type</label><select class="input" id="no-mode"><option>Dine-in</option><option>Room Service</option><option>Takeaway</option></select></div>
        <div class="field"><label for="no-where">Table / room</label><input class="input" id="no-where" placeholder="T4 or 712"></div>
        <label class="sw-row full" for="no-ctr"><span class="sw"><input type="checkbox" id="no-ctr"><span></span></span><span>Charge to the guest's room bill</span></label></div>
      <div class="field"><label>Items</label><div class="no-items">${dishes.map(d => `<div class="no-it ${d.soldOut ? "off" : ""}"><img src="${d.img}" alt=""><div style="min-width:0"><b>${esc(d.name)}</b><span class="subtle">${money(d.price)}${d.soldOut ? " · sold out" : ""}</span></div><input type="number" min="0" max="20" value="0" class="input" data-q="${d.id}" ${d.soldOut ? "disabled" : ""} aria-label="Quantity of ${esc(d.name)}"></div>`).join("")}</div></div>
      <div class="field"><label for="no-notes">Kitchen notes</label><input class="input" id="no-notes" placeholder="Allergies, timing…"></div>
      <div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
      <div class="row editor-foot"><b id="no-total">Total $0.00</b><span class="spacer"></span><button type="button" class="btn btn-ghost" data-c>Cancel</button><button class="btn btn-primary"><i class="bi bi-send"></i>Send to kitchen</button></div></form>`, { wide: true });
    const f = m.el.querySelector("form"), $ = s => f.querySelector(s);
    const tot = () => { const s = [...f.querySelectorAll("[data-q]")].reduce((a, i) => a + (+i.value || 0) * Store.dish(i.dataset.q).price, 0); $("#no-total").textContent = "Subtotal " + money2(s); };
    f.querySelectorAll("[data-q]").forEach(i => i.oninput = tot);
    $("#no-guest").onchange = () => { const b = db().bookings.find(x => x.id === $("#no-guest").value); if (b) { $("#no-name").value = b.guestName; $("#no-mode").value = "Room Service"; $("#no-where").value = b.roomNo; $("#no-ctr").checked = true; } };
    f.querySelector("[data-c]").onclick = m.close;
    f.onsubmit = e => {
      e.preventDefault();
      const items = [...f.querySelectorAll("[data-q]")].filter(i => +i.value > 0).map(i => ({ id: i.dataset.q, qty: +i.value }));
      if (!items.length) { f.querySelector("[data-err]").textContent = "Add at least one item."; return; }
      const b = db().bookings.find(x => x.id === $("#no-guest").value), mode = $("#no-mode").value, where = $("#no-where").value.trim();
      const data = { userId: b ? b.userId : "", guestName: $("#no-name").value.trim() || (b ? b.guestName : "Walk-in guest"), items, mode, roomNo: mode === "Room Service" ? (b?.roomNo || where) : "", table: mode === "Dine-in" ? where : "", chargeToRoom: !!b && $("#no-ctr").checked, notes: $("#no-notes").value.trim() };
      if (K.live()) { K.apiSave("POST", "/api/orders", data, r => { UI.toast(`${r.order.id} sent to the kitchen`, "ok"); m.close(); }).then(e => { if (e) f.querySelector("[data-err]").textContent = e; }); return; }
      const cart = db().cart;
      const o = Store.placeOrder({ userId: b ? b.userId : "W" + Math.random().toString(36).slice(2, 7).toUpperCase(), guestName: $("#no-name").value.trim() || (b ? b.guestName : "Walk-in guest"), items, mode, roomNo: mode === "Room Service" ? (b?.roomNo || where) : "", table: mode === "Dine-in" ? where : "", chargeToRoom: !!b && $("#no-ctr").checked, notes: $("#no-notes").value.trim(), source: "Staff" });
      db().cart = cart; K.commit("Created order", `${o.id} · ${o.guestName} · ${mode}`); UI.toast(`${o.id} sent to the kitchen`, "ok"); m.close(); K.refresh();
    };
  };
  D.orders = () => {
    const st = K.st("orders", { tab: "board", f: "all", q: "" }), O = db().orders, t = T();
    const today = O.filter(o => o.created.slice(0, 10) === t && o.status !== "Cancelled");
    const late = D.activeOrders().filter(o => (Date.now() - new Date(o.created)) / 6e4 > 30).length;
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-hourglass-split"></i>Active orders</span><span class="v">${D.activeOrders().length}</span><span class="d ${late ? "down" : "subtle"}">${late ? `${late} waiting over 30 min` : "All on time"}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-receipt"></i>Orders today</span><span class="v">${today.length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-cash"></i>Food sales today</span><span class="v">${money(Math.round(K.sum(today, Store.orderTotal)))}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-door-open"></i>Room service today</span><span class="v">${today.filter(o => o.mode === "Room Service").length}</span></div></div>
    <div class="box"><div class="box-h">${K.tabs("orders", [["board", "bi-kanban", "Kitchen board"], ["list", "bi-list-ul", "All orders"]], st.tab)}<div class="row"><button class="btn btn-primary btn-sm" id="or-new"><i class="bi bi-plus-lg"></i>New order</button></div></div><div id="or-body"></div></div>`;
  };
  D.mount_orders = (root, qs) => {
    const st = K.st("orders", {}); K.bindTabs(root, "orders");
    root.querySelector("#or-new").onclick = K.newOrder;
    const body = root.querySelector("#or-body");
    const card = o => { const mins = Math.round((Date.now() - new Date(o.created)) / 6e4), late = mins > 30 && o.status !== "Delivered", nx = NEXT[o.status];
      return `<div class="k-card ${late ? "late" : ""}"><div class="row" style="justify-content:space-between;gap:6px"><b>${o.id}</b><span class="subtle" title="${K.dt(o.created)}"><i class="bi bi-clock"></i> ${mins < 60 ? mins + "m" : Math.round(mins / 60) + "h"}</span></div>
        <div class="subtle" style="font-size:.8rem">${esc(o.guestName)} · ${o.mode}${o.roomNo ? " · Room " + o.roomNo : o.table ? " · " + esc(o.table) : ""}</div>
        <ul>${o.items.map(it => `<li><b>${it.qty}×</b> ${esc(Store.dish(it.id)?.name || it.id)}</li>`).join("")}</ul>${o.notes ? `<div class="k-note"><i class="bi bi-exclamation-circle"></i> ${esc(o.notes)}</div>` : ""}
        <div class="row" style="justify-content:space-between;gap:6px"><span class="num subtle">${money2(Store.orderTotal(o))}</span><div class="row" style="gap:4px">${o.status === "Received" ? `<button class="icon-btn" data-cancel="${o.id}" title="Cancel order" aria-label="Cancel ${o.id}"><i class="bi bi-x-lg"></i></button>` : ""}${nx ? `<button class="btn btn-primary btn-sm" data-next="${o.id}"><i class="bi ${nx[2]}"></i>${nx[1]}</button>` : ""}</div></div></div>`; };
    const draw = () => {
      if (st.tab !== "list") {
        const t = T(), cols = FLOW.map(s => [s, db().orders.filter(o => o.status === s && (s !== "Delivered" || o.created.slice(0, 10) === t)).sort((a, b) => a.created.localeCompare(b.created))]);
        body.innerHTML = `<div class="kanban">${cols.map(([s, L]) => `<div class="k-col"><div class="k-h"><span>${s}${s === "Delivered" ? " today" : ""}</span><span class="cnt">${L.length}</span></div>${(s === "Delivered" ? L.slice(-6).reverse() : L).map(card).join("") || '<p class="subtle" style="padding:8px">Nothing here</p>'}</div>`).join("")}</div>`;
      } else {
        const q = st.q.toLowerCase(), L = db().orders.filter(o => (st.f === "all" || (st.f === "active" ? ["Received", "Preparing", "Ready"].includes(o.status) : st.f === "unpaid" ? !o.paid && o.status !== "Cancelled" : o.mode === st.f)) && (!q || (o.id + " " + o.guestName).toLowerCase().includes(q))).sort((a, b) => b.created.localeCompare(a.created));
        body.innerHTML = `<div class="row" style="margin-bottom:12px">${K.search("or-q", "Search order or guest", st.q)}${K.seg("or-f", [["all", "All"], ["active", "Active"], ["Room Service", "Room service"], ["Dine-in", "Dine-in"], ["Takeaway", "Takeaway"], ["unpaid", "Unpaid"]], st.f)}<span class="spacer"></span><button class="btn btn-ghost btn-sm" id="or-csv"><i class="bi bi-download"></i>Export</button></div>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Order</th><th>Guest</th><th>Items</th><th>Type</th><th class="r">Total</th><th>Billing</th><th>Status</th></tr></thead><tbody>${L.map(o => `<tr><td class="subtle">${o.id}<div>${K.dt(o.created)}</div></td><td><b style="font-weight:600">${esc(o.guestName)}</b></td><td style="min-width:200px">${o.items.map(it => `${it.qty}× ${esc(Store.dish(it.id)?.name || it.id)}`).join("<br>")}${o.notes ? `<div class="subtle">“${esc(o.notes)}”</div>` : ""}</td>
            <td>${o.mode}${o.roomNo ? `<div class="subtle">Room ${o.roomNo}</div>` : o.table ? `<div class="subtle">${esc(o.table)}</div>` : ""}</td><td class="r">${money2(Store.orderTotal(o))}</td><td>${o.paid ? '<span class="badge b-ok">Paid</span>' : o.chargeToRoom ? `<span class="badge b-blue"><i class="bi bi-door-open"></i>Room bill</span>` : `<span class="badge b-gray">Pay direct</span>`}</td>
            <td><select class="status-sel" data-o="${o.id}" aria-label="Order status">${[...FLOW, "Cancelled"].map(s => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("") || K.emptyRow(7, "No orders here.")}</tbody></table></div>`;
        body.querySelector("#or-q").oninput = e => { st.q = e.target.value; const p = e.target.selectionStart; draw(); const i = body.querySelector("#or-q"); i.focus(); i.setSelectionRange(p, p); };
        K.bindSeg(body, "or-f", v => { st.f = v; draw(); });
        body.querySelector("#or-csv").onclick = () => K.csv(`orders-${T()}.csv`, [["Order", "Created", "Guest", "Type", "Room/Table", "Items", "Total", "Status", "Charged to room", "Paid"], ...L.map(o => [o.id, o.created, o.guestName, o.mode, o.roomNo || o.table, o.items.map(it => `${it.qty}x ${Store.dish(it.id)?.name}`).join("; "), Store.orderTotal(o).toFixed(2), o.status, o.chargeToRoom ? "Yes" : "No", o.paid ? "Yes" : "No"])]);
        body.querySelectorAll("[data-o]").forEach(s => s.onchange = () => { const o = db().orders.find(x => x.id === s.dataset.o); setStatus(o, s.value); UI.toast(`${o.id} marked ${s.value}`, "ok"); });
      }
      body.querySelectorAll("[data-next]").forEach(b => b.onclick = () => { const o = db().orders.find(x => x.id === b.dataset.next); setStatus(o, NEXT[o.status][0]); UI.toast(`${o.id}: ${o.status}`, "ok"); K.refresh(); });
      body.querySelectorAll("[data-cancel]").forEach(b => b.onclick = () => { const o = db().orders.find(x => x.id === b.dataset.cancel); K.confirm(`Cancel ${o.id}?`, "The guest won't be charged for it.", () => { setStatus(o, "Cancelled"); UI.toast(`${o.id} cancelled`); K.refresh(); }, { label: "Cancel order" }); });
    };
    draw();
    const open = qs && qs.get("o"); if (open) { st.tab = "list"; st.q = open; draw(); }
  };

  // ============================================================ TABLE RESERVATIONS
  const RS = ["Confirmed", "Seated", "Completed", "No-show", "Cancelled"];
  const resEditor = (r, date) => {
    const isNew = !r, tables = db().tables.filter(t => t.active);
    K.editor({ title: isNew ? "New table reservation" : `Reservation ${r.id}`, wide: false,
      fields: [{ k: "guestName", l: "Guest name", req: true }, { k: "phone", l: "Phone", t: "tel" }, { k: "date", l: "Date", t: "date", req: true }, { k: "time", l: "Time", t: "time", req: true }, { k: "people", l: "Party size", t: "number", min: 1, max: db().settings.restaurant.maxParty || 12, req: true },
        { k: "table", l: "Table", t: "select", o: [["", "Assign later"], ...tables.map(t => [t.id, `${t.id} · ${t.seats} seats · ${t.zone}`])] }, { k: "status", l: "Status", t: "select", o: RS }, { k: "notes", l: "Notes", t: "textarea", ph: "Occasion, allergies, high chair…" }],
      vals: r || { date, time: "19:30", people: 2, status: "Confirmed" },
      del: isNew ? null : { label: "Delete", run: () => { db().reservations = db().reservations.filter(x => x.id !== r.id); K.commit("Deleted reservation", r.id); K.refresh(); } },
      save(v) {
        const tb = db().tables.find(t => t.id === v.table);
        if (tb && tb.seats < v.people) return `${tb.id} seats ${tb.seats}. Pick a larger table for ${v.people}.`;
        if (tb && db().reservations.some(x => x.id !== r?.id && x.table === v.table && x.date === v.date && !["Cancelled", "No-show", "Completed"].includes(x.status) && Math.abs(toMin(x.time) - toMin(v.time)) < 90)) return `${tb.id} is already booked within 90 minutes of ${v.time}.`;
        if (isNew && K.live()) return K.apiSave("POST", "/api/reservations", { ...v, userId: "" }, () => UI.toast(`Table booked for ${esc(v.guestName)}`, "ok"));
        if (isNew) { const n = Store.reserve({ ...v, userId: "W" + Math.random().toString(36).slice(2, 7).toUpperCase() }); K.commit("Created reservation", `${n.id} · ${v.guestName} · ${v.date} ${v.time}`); UI.toast(`Table booked for ${esc(v.guestName)}`, "ok"); }
        else { Object.assign(r, v); K.commit("Updated reservation", `${r.id} · ${r.status}`); UI.toast("Reservation saved", "ok"); }
        K.refresh();
      } });
  };
  const toMin = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
  const tableEditor = t => K.editor({ title: t ? `Table ${t.id}` : "Add table", wide: false,
    fields: [{ k: "id", l: "Table name", req: true, ph: "T13" }, { k: "seats", l: "Seats", t: "number", min: 1, max: 20, req: true }, { k: "zone", l: "Area", t: "select", o: ["Window", "Main room", "Terrace", "Bar", "Private room"] }, { k: "active", l: "Available for bookings", t: "switch" }],
    vals: t || { seats: 4, zone: "Main room", active: true },
    del: t ? { label: "Remove table", run: () => { db().tables = db().tables.filter(x => x !== t); K.commit("Removed table", t.id); K.refresh(); } } : null,
    save(v) { if (db().tables.some(x => x !== t && x.id.toLowerCase() === v.id.toLowerCase())) return "A table with that name already exists."; if (t) Object.assign(t, v); else db().tables.push(v); K.commit(t ? "Updated table" : "Added table", v.id); K.refresh(); } });

  D.reservations = () => {
    const st = K.st("reservations", { date: T(), tab: "list", f: "all" }), R = db().reservations.filter(r => r.date === st.date);
    const live = R.filter(r => !["Cancelled", "No-show"].includes(r.status)), lunch = live.filter(r => toMin(r.time) < 16 * 60), dinner = live.filter(r => toMin(r.time) >= 16 * 60);
    const seats = K.sum(db().tables.filter(t => t.active), t => t.seats);
    return `<div class="box"><div class="box-h"><div class="row"><button class="icon-btn" id="rs-prev" aria-label="Previous day"><i class="bi bi-chevron-left"></i></button><input type="date" class="input sel-sm" id="rs-date" value="${st.date}" aria-label="Date"><button class="icon-btn" id="rs-next" aria-label="Next day"><i class="bi bi-chevron-right"></i></button><button class="btn btn-ghost btn-sm" id="rs-today">Today</button></div>
      ${K.tabs("reservations", [["list", "bi-list-ul", "Bookings", live.length], ["tables", "bi-grid", "Tables & floor"]], st.tab)}<button class="btn btn-primary btn-sm" id="rs-new"><i class="bi bi-plus-lg"></i>New reservation</button></div>
      <div class="stats" style="margin-bottom:16px"><div class="stat flat"><span class="k">Lunch covers</span><span class="v">${K.sum(lunch, r => +r.people)}</span><span class="d subtle">${lunch.length} tables · ${esc(db().settings.restaurant.lunch)}</span></div><div class="stat flat"><span class="k">Dinner covers</span><span class="v">${K.sum(dinner, r => +r.people)}</span><span class="d subtle">${dinner.length} tables · ${esc(db().settings.restaurant.dinner)}</span></div>
        <div class="stat flat"><span class="k">Seated now</span><span class="v">${R.filter(r => r.status === "Seated").length}</span></div><div class="stat flat"><span class="k">Capacity</span><span class="v">${seats}</span><span class="d subtle">seats across ${db().tables.filter(t => t.active).length} tables</span></div></div>
      <div id="rs-body"></div></div>`;
  };
  D.mount_reservations = root => {
    const st = K.st("reservations", {}); K.bindTabs(root, "reservations");
    const shift = n => { st.date = U().iso(U().addDays(U().parse(st.date), n)); K.refresh(); };
    root.querySelector("#rs-prev").onclick = () => shift(-1); root.querySelector("#rs-next").onclick = () => shift(1);
    root.querySelector("#rs-today").onclick = () => { st.date = T(); K.refresh(); };
    root.querySelector("#rs-date").onchange = e => { if (e.target.value) { st.date = e.target.value; K.refresh(); } };
    root.querySelector("#rs-new").onclick = () => resEditor(null, st.date);
    const body = root.querySelector("#rs-body");
    if (st.tab === "tables") {
      const R = db().reservations.filter(r => r.date === st.date && !["Cancelled", "No-show"].includes(r.status));
      body.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="subtle">Each table shows its bookings for ${UI.date(st.date)}. Unassigned bookings are listed underneath.</span><button class="btn btn-ghost btn-sm" id="tb-add"><i class="bi bi-plus-lg"></i>Add table</button></div>
        <div class="tables-grid">${db().tables.map(t => { const on = R.filter(r => r.table === t.id).sort((a, b) => a.time.localeCompare(b.time));
          return `<div class="tbl-card ${t.active ? "" : "off"}"><div class="row" style="justify-content:space-between"><b>${t.id}</b><button class="icon-btn" data-tb="${t.id}" aria-label="Edit table ${t.id}"><i class="bi bi-pencil"></i></button></div><span class="subtle"><i class="bi bi-people"></i> ${t.seats} · ${t.zone}${t.active ? "" : " · off"}</span>
            ${on.map(r => `<span class="slot ${r.status === "Seated" ? "seated" : ""}">${r.time} · ${esc(r.guestName.split(" ")[0])} (${r.people})</span>`).join("") || '<span class="subtle" style="font-size:.78rem">Free all day</span>'}</div>`; }).join("")}</div>
        <h3 style="font-size:.95rem;margin:18px 0 8px">Unassigned</h3>${R.filter(r => !r.table).map(r => `<div class="alert-row" style="grid-template-columns:auto 1fr auto"><b>${r.time}</b><span>${esc(r.guestName)} · ${r.people} people</span><button class="btn btn-ghost btn-sm" data-auto="${r.id}"><i class="bi bi-magic"></i>Auto-assign</button></div>`).join("") || '<p class="muted">Every booking has a table.</p>'}`;
      body.querySelector("#tb-add").onclick = () => tableEditor(null);
      body.querySelectorAll("[data-tb]").forEach(b => b.onclick = () => tableEditor(db().tables.find(t => t.id === b.dataset.tb)));
      body.querySelectorAll("[data-auto]").forEach(b => b.onclick = () => {
        const r = db().reservations.find(x => x.id === b.dataset.auto);
        const t = db().tables.filter(t => t.active && t.seats >= r.people).sort((a, c) => a.seats - c.seats).find(t => !R.some(x => x.table === t.id && Math.abs(toMin(x.time) - toMin(r.time)) < 90));
        if (!t) { UI.toast("No free table fits this party at that time", "bad"); return; }
        r.table = t.id; K.commit("Assigned table", `${r.id} → ${t.id}`); UI.toast(`${esc(r.guestName)} → ${t.id}`, "ok"); K.refresh();
      });
      return;
    }
    const L = db().reservations.filter(r => r.date === st.date).sort((a, b) => a.time.localeCompare(b.time));
    body.innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Time</th><th>Guest</th><th class="r">Party</th><th>Table</th><th>Notes</th><th>Status</th><th></th></tr></thead><tbody>${L.map(r => `<tr><td><b>${r.time}</b></td><td><b style="font-weight:600">${esc(r.guestName)}</b><div class="subtle">${esc(r.phone || r.id)}</div></td><td class="r">${r.people}</td>
      <td><select class="status-sel" data-rt="${r.id}" aria-label="Table for ${esc(r.guestName)}"><option value="">—</option>${db().tables.filter(t => t.active).map(t => `<option value="${t.id}" ${r.table === t.id ? "selected" : ""} ${t.seats < r.people ? "disabled" : ""}>${t.id} (${t.seats})</option>`).join("")}</select></td>
      <td class="subtle" style="max-width:220px">${esc(r.notes || "")}</td><td><select class="status-sel" data-rs="${r.id}" aria-label="Status">${RS.map(s => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></td><td class="r"><button class="icon-btn" data-re="${r.id}" aria-label="Edit"><i class="bi bi-pencil-square"></i></button></td></tr>`).join("") || K.emptyRow(7, `No reservations on ${UI.date(st.date)}.`)}</tbody></table></div>`;
    const by = id => db().reservations.find(x => x.id === id);
    body.querySelectorAll("[data-rs]").forEach(s => s.onchange = () => { const r = by(s.dataset.rs); r.status = s.value; K.commit("Reservation status", `${r.id} → ${r.status}`); UI.toast(`${esc(r.guestName)}: ${r.status}`, "ok"); });
    body.querySelectorAll("[data-rt]").forEach(s => s.onchange = () => { const r = by(s.dataset.rt); r.table = s.value; K.commit("Assigned table", `${r.id} → ${s.value || "none"}`); UI.toast(s.value ? `Table ${s.value} assigned` : "Table cleared", "ok"); });
    body.querySelectorAll("[data-re]").forEach(b => b.onclick = () => resEditor(by(b.dataset.re), st.date));
  };
})();
