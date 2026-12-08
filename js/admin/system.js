/* Stay&Dine staff console — Reviews moderation, Staff & roles, Hotel settings, AI & integrations, Audit log */
(function () {
  const D = window.Admin, K = window.AK;
  const { esc, money } = UI;
  const U = () => Store.util;
  const db = () => Store.db;
  const set = () => db().settings;
  const H = () => db().catalog.hotel;

  // ============================================================ REVIEWS
  const draftReply = r => {
    const first = r.name.split(" ")[0], neg = r.sentiment?.label === "Negative";
    const topic = /food|steak|soup|salmon|pasta|dinner|mains|burger/i.test(r.text) ? "the kitchen team" : /check-in|front desk|booking/i.test(r.text) ? "our front office team" : /air|room|bed|wi-fi|wifi/i.test(r.text) ? "our housekeeping and engineering teams" : "the team";
    return neg ? `Dear ${first}, thank you for telling us about this, and we're sorry your ${r.about === "Restaurant" ? "meal" : "stay"} fell short. I've shared your feedback with ${topic} so we can put it right. Please email ${H().email} so I can follow up with you personally. — ${K.me()?.name || "The Stay&Dine team"}`
      : `Thank you, ${first}! We're delighted you enjoyed your ${r.about === "Restaurant" ? "time at Stay&Dine Kitchen" : "stay"}, and I'll pass your kind words on to ${topic}. We look forward to welcoming you back. — ${K.me()?.name || "The Stay&Dine team"}`;
  };
  const replyEditor = r => K.editor({ title: `Reply to ${r.name}`, sub: `<span style="color:var(--gold)">${UI.stars(r.stars)}</span> · ${esc(r.text)}`, saveLabel: r.reply ? "Update reply" : "Publish reply",
    fields: [{ k: "reply", l: "Public reply (shown under the review on the website)", t: "textarea", rows: 5, req: true }], vals: { reply: r.reply || draftReply(r) },
    extra: `<button type="button" class="btn btn-ghost btn-sm" id="rv-draft" style="align-self:flex-start"><i class="bi bi-stars"></i>Write an AI draft again</button>`,
    del: r.reply ? { label: "Remove reply", run: () => { delete r.reply; K.commit("Removed review reply", r.name); K.refresh(); } } : null,
    onMount: f => f.querySelector("#rv-draft").onclick = () => f.querySelector("#f-reply").value = draftReply(r),
    save(v) { r.reply = v.reply; r.repliedBy = K.me()?.name; r.repliedAt = new Date().toISOString(); K.commit("Replied to review", r.name); UI.toast("Reply published on the reviews page", "ok"); K.refresh(); } });
  D.reviews = () => {
    const st = K.st("reviews", { f: "all", q: "" }), R = D.reviewsScored(), pos = R.filter(r => r.sentiment.label === "Positive"), neg = R.filter(r => r.sentiment.label === "Negative");
    const topics = [["Staff & service", /staff|service|waiter|front desk|friendly|rude/], ["Food", /food|steak|pasta|soup|salmon|burger|cake|dessert|breakfast|dinner/], ["Room & comfort", /room|bed|bathroom|clean|air conditioning|suite/], ["Speed & waiting", /wait|long|quick|slow|took/]];
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-chat-square-text"></i>Reviews</span><span class="v">${R.length}</span><span class="d subtle">${(K.sum(R, r => r.stars) / R.length).toFixed(1)} ★ average</span></div>
      <div class="stat"><span class="k"><i class="bi bi-emoji-smile" style="color:var(--success)"></i>Positive</span><span class="v">${pos.length}</span><span class="d up">${Math.round(pos.length / R.length * 100)}%</span></div>
      <div class="stat"><span class="k"><i class="bi bi-emoji-frown" style="color:var(--error)"></i>Awaiting reply</span><span class="v">${neg.filter(r => !r.reply && !r.hidden).length}</span><span class="d subtle">negative, no response yet</span></div>
      <div class="stat"><span class="k"><i class="bi bi-reply"></i>Response rate</span><span class="v">${Math.round(R.filter(r => r.reply).length / R.length * 100)}%</span></div></div>
    <div class="box"><div class="box-h"><h3>Sentiment by topic <span class="badge b-ai"><i class="bi bi-stars"></i>POST /predict-sentiment</span></h3></div><div class="topics">${topics.map(([n, re]) => { const L = R.filter(r => re.test(r.text.toLowerCase())), p = L.filter(r => r.sentiment.label === "Positive").length, s = L.length ? p / L.length : 0;
      return `<div class="topic"><b>${n}</b><span class="subtle">${L.length} mentions</span><div class="row" style="gap:8px;flex-wrap:nowrap"><span class="stock"><span style="width:${s * 100}%;background:${s >= .6 ? D.C.ok : s >= .4 ? D.C.gold : D.C.bad}"></span></span><span class="num subtle">${Math.round(s * 100)}%</span></div></div>`; }).join("")}</div></div>
    <div class="box"><div class="box-h"><div class="row">${K.search("rv-q", "Search reviews", st.q)}${K.seg("rv-f", [["all", "All"], ["Negative", "Negative"], ["Positive", "Positive"], ["unanswered", "Unanswered"], ["hidden", "Hidden"]], st.f)}</div></div><div id="rv-list" class="stack" style="gap:0"></div></div>`;
  };
  D.mount_reviews = root => {
    const st = K.st("reviews", {});
    const draw = () => {
      const q = st.q.toLowerCase(), L = D.reviewsScored().filter(r => (!q || (r.text + " " + r.name).toLowerCase().includes(q)) && (st.f === "all" ? true : st.f === "hidden" ? r.hidden : st.f === "unanswered" ? !r.reply && !r.hidden : r.sentiment.label === st.f));
      root.querySelector("#rv-list").innerHTML = L.map(r => `<article class="a-review ${r.hidden ? "is-hidden" : ""}"><div class="row" style="gap:10px;flex-wrap:nowrap">${K.avatar(r.name)}<div style="flex:1;min-width:0"><b>${esc(r.name)}</b> <span style="color:var(--gold)">${UI.stars(r.stars)}</span><div class="subtle">${UI.date(r.date, { month: "short", day: "numeric", year: "numeric" })} · ${r.about}${r.hidden ? " · hidden from website" : ""}</div></div>${UI.sentBadge(r.sentiment)}</div>
        <p>${esc(r.text)}</p>${r.reply ? `<div class="rv-reply"><b><i class="bi bi-reply"></i> ${esc(r.repliedBy || "Stay&Dine")} replied</b><p>${esc(r.reply)}</p></div>` : ""}
        <div class="row" style="gap:8px"><button class="btn ${!r.reply && r.sentiment.label === "Negative" ? "btn-primary" : "btn-ghost"} btn-sm" data-rp="${r.id}"><i class="bi bi-reply"></i>${r.reply ? "Edit reply" : "Reply"}</button><button class="btn btn-ghost btn-sm" data-hd="${r.id}"><i class="bi ${r.hidden ? "bi-eye" : "bi-eye-slash"}"></i>${r.hidden ? "Show on website" : "Hide"}</button><button class="btn btn-ghost btn-sm danger" data-dl="${r.id}"><i class="bi bi-trash"></i>Delete</button></div></article>`).join("") || K.empty("No reviews match.", "bi-chat-square-text");
      const by = id => db().reviews.find(x => x.id === id);
      root.querySelectorAll("[data-rp]").forEach(b => b.onclick = () => replyEditor(by(b.dataset.rp)));
      root.querySelectorAll("[data-hd]").forEach(b => b.onclick = () => { const r = by(b.dataset.hd); r.hidden = !r.hidden; K.commit(r.hidden ? "Hid review" : "Showed review", r.name); UI.toast(r.hidden ? "Review hidden from the website" : "Review visible again", "ok"); K.refresh(); });
      root.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => { const r = by(b.dataset.dl); K.confirm("Delete this review?", "Only delete spam or abusive content. To take it off the website but keep the record, hide it instead.", () => { db().reviews = db().reviews.filter(x => x !== r); K.commit("Deleted review", r.name); K.refresh(); }, { label: "Delete review" }); });
    };
    root.querySelector("#rv-q").oninput = e => { st.q = e.target.value; draw(); };
    K.bindSeg(root, "rv-f", v => { st.f = v; draw(); });
    draw(); Store.save();
  };

  // ============================================================ STAFF & ROLES
  const staff = () => db().users.filter(u => u.role === "admin" && !u.removed);   // removed staff stay in the database (audit names) but not on the team
  const gms = () => staff().filter(u => !u.disabled && (u.staffRole || "General manager") === "General manager");
  const staffEditor = u => {
    const isNew = !u, me = K.me();
    K.editor({ title: isNew ? "Add staff member" : u.name, sub: isNew ? "They can log in to the staff portal at #/admin with this email and password." : `Last signed in ${u.lastLogin ? K.ago(u.lastLogin) : "never"}`,
      fields: [{ k: "name", l: "Full name", req: true }, { k: "email", l: "Work email", t: "email", req: true }, { k: "staffRole", l: "Role", t: "select", o: Object.keys(db().roles) }, { k: "title", l: "Job title", ph: "Front Desk Agent" },
        { k: "shift", l: "Shift", t: "select", o: ["Morning", "Day", "Evening", "Night", "Flexible"] }, { k: "phone", l: "Phone", t: "tel" }, { k: "password", l: isNew ? "Temporary password" : "New password", t: "text", hint: isNew ? "Leave blank to generate one." : "Leave blank to keep the current password." }, { k: "active", l: "Account active", t: "switch" }],
      vals: u ? { ...u, password: "", active: !u.disabled } : { staffRole: "Front desk", shift: "Day", active: true },
      del: isNew || u.id === me.id ? null : { label: "Remove staff", title: `Remove ${u.name}?`, text: "They lose access straight away. Their past actions stay in the audit log.", run: () => { if ((u.staffRole || "General manager") === "General manager" && gms().length < 2) { UI.toast("Keep at least one active general manager", "bad"); return; } if (K.live()) return K.api("DELETE", `/api/admin/staff/${encodeURIComponent(u.id)}`, null, () => UI.toast(`${esc(u.name)} removed`, "ok")); db().users = db().users.filter(x => x !== u); K.commit("Removed staff", u.name); K.refresh(); } },
      save(v) {
        if (!/^\S+@\S+\.\S+$/.test(v.email)) return "Enter a valid email.";
        if (db().users.some(x => x !== u && x.email.toLowerCase() === v.email.toLowerCase())) return "Someone already uses this email.";
        if (u && u.id === me.id && (!v.active || v.staffRole !== u.staffRole) && (u.staffRole || "General manager") === "General manager" && gms().length < 2) return "You're the only general manager. Make someone else a general manager first.";
        if (u && u.id === me.id && !v.active) return "You can't deactivate your own account.";
        const { password, active, ...rest } = v;
        if (K.live()) return isNew ? K.apiSave("POST", "/api/admin/staff", v, r => UI.toast(`${esc(v.name)} added. Password: <b>${esc(r.password)}</b>`, "ok"))
          : K.apiSave("PATCH", `/api/admin/staff/${encodeURIComponent(u.id)}`, v, () => UI.toast(`${esc(v.name)} saved`, "ok"));
        if (isNew) { const pw = password || "Staff" + Math.floor(1000 + Math.random() * 9000); db().users.push({ id: U().uid("S"), role: "admin", ...rest, password: pw, disabled: !active, joined: K.today() }); K.commit("Added staff", `${v.name} · ${v.staffRole}`); UI.toast(`${esc(v.name)} added. Password: <b>${esc(pw)}</b>`, "ok"); }
        else { const was = u.staffRole; Object.assign(u, rest); u.disabled = !active; if (password) u.password = password; K.commit("Updated staff", `${u.name}${was !== u.staffRole ? ` · ${was} → ${u.staffRole}` : ""}${password ? " · password changed" : ""}`); UI.toast(`${esc(u.name)} saved`, "ok"); }
        K.refresh();
      } });
  };
  D.staff = () => {
    const st = K.st("staff", { tab: "team" }), S = staff(), roles = db().roles;
    const tabs = K.tabs("staff", [["team", "bi-people", "Team", S.length], ["roles", "bi-shield-lock", "Roles & permissions"]], st.tab);
    if (st.tab === "roles") {
      const names = D.SECTIONS.map(x => [x[0], x[2]]);
      return `<div class="box"><div class="box-h">${tabs}<button class="btn btn-primary btn-sm" id="rl-new"><i class="bi bi-plus-lg"></i>New role</button></div>
        <p class="subtle" style="margin:-4px 0 14px">Tick the sections each role can open. Changes apply the next time a page loads. The general manager always has full access.</p>
        <div class="tbl-wrap"><table class="tbl perm"><thead><tr><th>Section</th>${Object.keys(roles).map(r => `<th class="c">${esc(r)}<div style="font-weight:500;text-transform:none;letter-spacing:0">${S.filter(u => (u.staffRole || "General manager") === r).length} staff${r !== "General manager" && !S.some(u => u.staffRole === r) ? ` · <button class="btn-link" data-rdel="${esc(r)}">delete</button>` : ""}</div></th>`).join("")}</tr></thead>
        <tbody>${names.map(([k, l]) => `<tr><td><b style="font-weight:600">${l}</b></td>${Object.keys(roles).map(r => `<td class="c"><input type="checkbox" data-perm="${esc(r)}|${k}" ${roles[r].includes(k) ? "checked" : ""} ${r === "General manager" ? "disabled" : ""} aria-label="${esc(r)} can open ${l}"></td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
    }
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-person-badge"></i>Staff accounts</span><span class="v">${S.length}</span><span class="d subtle">${S.filter(u => u.disabled).length} inactive</span></div>
      ${["Morning", "Day", "Evening", "Night"].slice(0, 3).map(sh => `<div class="stat"><span class="k"><i class="bi bi-clock"></i>${sh} shift</span><span class="v">${S.filter(u => u.shift === sh && !u.disabled).length}</span></div>`).join("")}</div>
    <div class="box"><div class="box-h">${tabs}<button class="btn btn-primary btn-sm" id="sf-new"><i class="bi bi-person-plus"></i>Add staff</button></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Role</th><th>Shift</th><th>Phone</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead><tbody>
      ${S.map(u => `<tr><td><div class="row" style="gap:10px;flex-wrap:nowrap">${K.avatar(u.name)}<div><b style="font-weight:600">${esc(u.name)}</b>${u.id === K.me().id ? ' <span class="badge b-blue">You</span>' : ""}<div class="subtle">${esc(u.title || "")} · ${esc(u.email)}</div></div></div></td><td><span class="badge b-gray">${esc(u.staffRole || "General manager")}</span></td><td class="subtle">${esc(u.shift || "—")}</td><td class="subtle">${esc(u.phone || "")}</td><td class="subtle">${u.lastLogin ? K.ago(u.lastLogin) : "Never"}</td>
        <td>${u.disabled ? '<span class="badge b-bad">Inactive</span>' : '<span class="badge b-ok">Active</span>'}</td><td class="r"><button class="icon-btn" data-sf="${u.id}" aria-label="Edit ${esc(u.name)}"><i class="bi bi-pencil-square"></i></button></td></tr>`).join("")}</tbody></table></div>
      <p class="subtle" style="margin-top:12px">Demo staff logins use the password <b>staff123</b>, e.g. chef@stayanddine.com (Kitchen) or housekeeping@stayanddine.com (Housekeeping).</p></div>`;
  };
  D.mount_staff = root => {
    K.bindTabs(root, "staff");
    root.querySelector("#sf-new")?.addEventListener("click", () => staffEditor(null));
    root.querySelectorAll("[data-sf]").forEach(b => b.onclick = () => staffEditor(db().users.find(u => u.id === b.dataset.sf)));
    root.querySelectorAll("[data-perm]").forEach(c => c.onchange = () => { const [r, k] = c.dataset.perm.split("|"), L = db().roles[r]; if (c.checked) { if (!L.includes(k)) L.push(k); } else db().roles[r] = L.filter(x => x !== k); K.commit("Changed permission", `${r} ${c.checked ? "can" : "can't"} open ${k}`); UI.toast(`${esc(r)}: ${k} ${c.checked ? "allowed" : "removed"}`, "ok"); });
    root.querySelectorAll("[data-rdel]").forEach(b => b.onclick = () => { delete db().roles[b.dataset.rdel]; K.commit("Deleted role", b.dataset.rdel); K.refresh(); });
    root.querySelector("#rl-new")?.addEventListener("click", () => K.editor({ title: "New role", wide: false, fields: [{ k: "name", l: "Role name", req: true, ph: "Night manager" }, { k: "copy", l: "Start with the permissions of", t: "select", o: [["", "Nothing"], ...Object.keys(db().roles)] }],
      save(v) { if (db().roles[v.name]) return "That role already exists."; db().roles[v.name] = v.copy ? [...db().roles[v.copy]] : []; K.commit("Created role", v.name); K.refresh(); } }));
  };

  // ============================================================ HOTEL SETTINGS
  const TABS = [["profile", "bi-building", "Hotel profile"], ["hours", "bi-clock", "Hours & policies"], ["fees", "bi-percent", "Taxes & fees"], ["site", "bi-globe", "Guest website"], ["restaurant", "bi-cup-hot", "Restaurant"], ["alerts", "bi-bell", "Notifications"], ["data", "bi-database", "Data & backup"]];
  const FORMS = {
    profile: [{ k: "name", l: "Hotel name", req: true }, { k: "phone", l: "Phone", t: "tel", req: true }, { k: "email", l: "Email", t: "email", req: true }, { k: "address", l: "Address", full: true, req: true }],
    hours: [{ k: "checkIn", l: "Check-in from", req: true }, { k: "checkOut", l: "Check-out by", req: true }, { k: "breakfast", l: "Breakfast" }, { k: "restaurant", l: "Restaurant hours" }, { k: "roomService", l: "Room service" }, { k: "pool", l: "Pool" }, { k: "gym", l: "Gym" }, { k: "lateCheckoutFee", l: "Late check-out fee", t: "money", min: 0 },
      { k: "cancellation", l: "Cancellation policy", t: "textarea" }, { k: "depositRequired", l: "Require a deposit for new bookings", t: "switch" }],
    fees: [{ k: "taxRate", l: "Tax rate", t: "pct", min: 0, max: 40, step: .1, hint: "Applied to rooms, food and service." }, { k: "serviceRate", l: "Service charge on food", t: "pct", min: 0, max: 30, step: .1 }],
    site: [{ sec: "Features" }, { k: "onlineBooking", l: "Online room booking", t: "switch" }, { k: "roomService", l: "Room service ordering", t: "switch" }, { k: "takeaway", l: "Takeaway ordering", t: "switch" }, { k: "reservations", l: "Table reservations", t: "switch" }, { k: "reviews", l: "Reviews page", t: "switch" }, { k: "chatbot", l: "AI concierge (chat)", t: "switch" },
      { sec: "Announcement" }, { k: "annOn", l: "Show an announcement to guests", t: "switch" }, { k: "annText", l: "Announcement text", t: "textarea", rows: 2 }],
    restaurant: [{ k: "lunch", l: "Lunch service", ph: "12:00–14:30", req: true, hint: "24-hour times, e.g. 12:00–14:30" }, { k: "dinner", l: "Dinner service", ph: "18:00–22:00", req: true }, { k: "slotMinutes", l: "Booking slot length (minutes)", t: "select", o: [["15", "15"], ["30", "30"], ["45", "45"], ["60", "60"]] }, { k: "maxParty", l: "Largest party online", t: "number", min: 1, max: 20 }],
    alerts: [{ k: "newOrder", l: "New restaurant orders", t: "switch" }, { k: "lowStock", l: "Low stock", t: "switch" }, { k: "highRisk", l: "High cancellation risk arrivals (next 7 days)", t: "switch" }, { k: "negativeReview", l: "Negative reviews without a reply", t: "switch" }, { k: "dirtyArrival", l: "Dirty rooms with arrivals today", t: "switch" }]
  };
  const valsFor = tab => {
    const s = set(), h = H();
    if (tab === "profile" || tab === "hours") return h;
    if (tab === "fees") return { taxRate: +(h.taxRate * 100).toFixed(2), serviceRate: +(h.serviceRate * 100).toFixed(2) };
    if (tab === "site") return { ...s.features, annOn: s.announcement.on, annText: s.announcement.text };
    if (tab === "restaurant") return { ...s.restaurant, slotMinutes: String(s.restaurant.slotMinutes) };
    if (tab === "alerts") return s.alerts;
  };
  const saveTab = (tab, v) => {
    const s = set(), h = H();
    if (tab === "profile" || tab === "hours") Object.assign(h, v);
    if (tab === "fees") { h.taxRate = (v.taxRate || 0) / 100; h.serviceRate = (v.serviceRate || 0) / 100; }
    if (tab === "site") { const { annOn, annText, ...f } = v; Object.assign(s.features, f); s.announcement = { on: annOn, text: annText }; }
    if (tab === "restaurant") { if (!/^\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}$/.test(v.lunch) || !/^\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}$/.test(v.dinner)) return "Use times like 12:00–14:30."; Object.assign(s.restaurant, v, { slotMinutes: +v.slotMinutes }); }
    if (tab === "alerts") Object.assign(s.alerts, v);
    Store.applyCatalog(); document.getElementById("footer").innerHTML = UI.footer();
    K.commit("Changed settings", TABS.find(t => t[0] === tab)[2]); UI.toast("Settings saved. The guest website is updated.", "ok"); K.refresh();
  };
  D.settings = () => {
    const st = K.st("settings", { tab: "profile" }), tab = st.tab, nav = `<nav class="set-nav">${TABS.map(([k, i, l]) => `<button class="${k === tab ? "on" : ""}" data-stab="${k}"><i class="bi ${i}"></i>${l}</button>`).join("")}</nav>`;
    if (tab === "data") {
      let bytes = 0; try { bytes = (localStorage.getItem("staydine_db_v2") || "").length; } catch (e) { }
      return `<div class="settings">${nav}<div class="box stack" style="gap:18px"><div><h3>Data &amp; backup</h3><p class="muted">This prototype keeps its data in this browser (${(bytes / 1024).toFixed(0)} KB). In production these map to the Flask database.</p></div>
        <div class="set-card"><div><b>Download a backup</b><p class="subtle">Everything: rooms, menu, bookings, orders, guests, staff, settings.</p></div><button class="btn btn-ghost" id="dt-exp"><i class="bi bi-download"></i>Download .json</button></div>
        <div class="set-card"><div><b>Restore from a backup</b><p class="subtle">Replaces all current data with the file's contents.</p></div><label class="btn btn-ghost"><i class="bi bi-upload"></i>Choose file<input type="file" accept="application/json,.json" hidden id="dt-imp"></label></div>
        <div class="set-card danger"><div><b>Reset demo data</b><p class="subtle">Restores the original rooms, menu, bookings and settings. You stay signed in.</p></div><button class="btn btn-danger" id="dt-reset"><i class="bi bi-arrow-counterclockwise"></i>Reset</button></div></div></div>`;
    }
    return `<div class="settings">${nav}<form class="box stack" id="set-form" novalidate style="gap:18px"><div><h3>${TABS.find(t => t[0] === tab)[2]}</h3><p class="muted">${({ profile: "Shown in the website footer, invoices and AI replies.", hours: "Used across the website, the AI concierge and booking confirmations.", fees: "Applied to every bill, cart and booking summary.", site: "Turn guest features on or off. Turned-off features disappear from the website.", restaurant: "Controls the reservation times guests can pick.", alerts: "Choose what appears in the notifications bell for staff." })[tab]}</p></div>
      ${K.form(FORMS[tab], valsFor(tab))}<div class="err" data-err style="color:var(--error);font-size:.85rem"></div><div class="row"><button class="btn btn-primary"><i class="bi bi-check2"></i>Save changes</button></div></form></div>`;
  };
  D.mount_settings = root => {
    const st = K.st("settings", {});
    root.querySelectorAll("[data-stab]").forEach(b => b.onclick = () => { st.tab = b.dataset.stab; K.refresh(); });
    const f = root.querySelector("#set-form");
    if (f) { K.bindForm(f); f.onsubmit = e => { e.preventDefault(); const v = K.read(f, FORMS[st.tab]), miss = K.need(v, FORMS[st.tab]); if (miss) { f.querySelector("[data-err]").textContent = miss; return; } const r = saveTab(st.tab, v); if (r) f.querySelector("[data-err]").textContent = r; }; }
    root.querySelector("#dt-exp")?.addEventListener("click", () => { const copy = JSON.parse(JSON.stringify(db())); copy.session = null; K.download(`staydine-backup-${K.today()}.json`, JSON.stringify(copy, null, 1), "application/json"); K.commit("Downloaded backup"); });
    root.querySelector("#dt-imp")?.addEventListener("change", e => { const file = e.target.files[0]; if (!file) return; const r = new FileReader(); r.onload = () => { try { const data = JSON.parse(r.result); K.confirm("Replace all data with this backup?", `${esc(file.name)} · ${data.bookings?.length ?? "?"} bookings, ${data.users?.length ?? "?"} accounts.`, () => { try { Store.replaceDb(data); Store.log("Restored backup", file.name); Store.save(); UI.toast("Backup restored", "ok"); K.refresh(); } catch (er) { UI.toast(esc(er.message), "bad"); } }, { label: "Restore" }); } catch (er) { UI.toast("That file isn't valid JSON", "bad"); } }; r.readAsText(file); });
    root.querySelector("#dt-reset")?.addEventListener("click", () => K.confirm("Reset all demo data?", "Every change made in the console, and every guest booking and order, will be replaced by the original demo data.", () => { Store.reset(); Store.log("Reset demo data"); Store.save(); document.getElementById("footer").innerHTML = UI.footer(); UI.toast("Demo data restored", "ok"); K.refresh(); }, { label: "Reset everything" }));
  };

  // ============================================================ AI & INTEGRATIONS
  const AIF = [{ sec: "Model server" }, { k: "backend", l: "Use the Flask model server", t: "switch", hint: "If it can't be reached, every call falls back to the built-in demo models." }, { k: "baseUrl", l: "Server URL", ph: "http://localhost:5000" },
    { sec: "Dynamic pricing" }, { k: "floor", l: "Lowest price (below base)", t: "pct", min: 0, max: 90 }, { k: "ceiling", l: "Highest price (above base)", t: "pct", min: 0, max: 300 }, { k: "autoApply", l: "Apply suggestions automatically when the Pricing page opens", t: "switch" },
    { sec: "Cancellation model" }, { k: "highRisk", l: "High risk from", t: "pct", min: 1, max: 99 }, { k: "mediumRisk", l: "Medium risk from", t: "pct", min: 1, max: 99 },
    { sec: "AI concierge" }, { k: "assistantName", l: "Assistant name", req: true }];
  const kbEditor = k => K.editor({ title: k ? "Edit answer" : "Teach the concierge", sub: "When a guest's message contains any keyword, the concierge replies with this answer before trying anything else.", wide: false,
    fields: [{ k: "keys", l: "Keywords (comma-separated)", req: true, ph: "spa, massage" }, { k: "answer", l: "Answer", t: "textarea", rows: 4, req: true }, { k: "on", l: "Active", t: "switch" }], vals: k || { on: true },
    del: k ? { label: "Delete", run: () => { db().kb = db().kb.filter(x => x !== k); K.commit("Deleted concierge answer", k.keys); K.refresh(); } } : null,
    save(v) { if (k) Object.assign(k, v); else db().kb.push({ id: U().uid("KB"), ...v }); K.commit(k ? "Updated concierge answer" : "Added concierge answer", v.keys); K.refresh(); } });
  D.ai = () => {
    const ai = set().ai, B = db().bookings.filter(b => b.status === "Confirmed").map(b => Models.cancellation(b));
    return `<div class="cards2 ai-grid"><form class="box stack" id="ai-form" novalidate style="gap:16px"><div class="box-h" style="margin:0"><h3><i class="bi bi-cpu"></i>Models &amp; rules</h3><span class="badge ${API.USE_BACKEND ? "b-ok" : "b-gray"}">${API.USE_BACKEND ? "Flask models" : "Demo models"}</span></div>
        ${K.form(AIF, ai)}<div class="note" id="ai-prev"></div><div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
        <div class="row"><button class="btn btn-primary"><i class="bi bi-check2"></i>Save</button><button type="button" class="btn btn-ghost" id="ai-test"><i class="bi bi-plug"></i>Test connection</button><span class="subtle" id="ai-res"></span></div></form>
      <div class="stack" style="gap:16px"><div class="box"><div class="box-h"><h3><i class="bi bi-chat-dots"></i>Concierge knowledge</h3><button class="btn btn-primary btn-sm" id="kb-new"><i class="bi bi-plus-lg"></i>Add answer</button></div>
          ${db().kb.map(k => `<div class="kb-row ${k.on === false ? "off" : ""}"><div style="min-width:0"><div class="row" style="gap:6px">${k.keys.split(",").map(x => `<span class="badge b-blue">${esc(x.trim())}</span>`).join("")}</div><p class="subtle" style="margin-top:6px">${esc(k.answer)}</p></div><button class="icon-btn" data-kb="${k.id}" aria-label="Edit answer"><i class="bi bi-pencil-square"></i></button></div>`).join("") || '<p class="muted">No custom answers yet.</p>'}</div>
        <div class="box"><div class="box-h"><h3><i class="bi bi-chat-square-quote"></i>Try the concierge</h3></div><form class="row" id="kb-try" style="flex-wrap:nowrap"><input class="input" id="kb-q" placeholder="Do you have a spa?" style="flex:1" aria-label="Test message"><button class="btn btn-ghost">Ask</button></form><div id="kb-out" class="kb-out"></div></div>
        <div class="box"><div class="box-h"><h3><i class="bi bi-shield-exclamation"></i>Risk spread now</h3><span class="subtle">${B.length} confirmed bookings</span></div>${["High", "Medium", "Low"].map(l => { const n = B.filter(r => r.level === l).length; return `<div class="share"><span>${l}</span><span class="stock"><span style="width:${n / Math.max(1, B.length) * 100}%;background:${l === "High" ? D.C.bad : l === "Medium" ? D.C.gold : D.C.ok}"></span></span><span class="num">${n}</span></div>`; }).join("")}</div>
        ${K.live() ? `<div class="box"><div class="box-h"><h3><i class="bi bi-chat-left-text"></i>Guest conversations</h3><span class="subtle" id="cv-count"></span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Guest</th><th>Last message</th><th class="r">Messages</th><th class="r"></th></tr></thead><tbody id="cv-rows"><tr><td colspan="4">${UI.spinner("Loading")}</td></tr></tbody></table></div></div>` : ""}</div></div>`;
  };
  // saved chatbot conversations (stored by the server; staff with the AI section can read and delete them)
  const CV_PAGE = 20;
  const convoWho = c => { const u = c.user_id && db().users.find(x => x.id === c.user_id); return u ? u.name : c.user_id ? c.user_id : "Website visitor"; };
  const convoOpen = async c => {
    let d; try { d = await Sync.api("GET", `/api/admin/chat/conversations/${encodeURIComponent(c.id)}`); } catch (e) { UI.toast(esc(e.message), "bad"); return; }
    const m = UI.modal(`<div class="stack" style="gap:14px"><div><h2>${esc(convoWho(c))}</h2><p class="muted">${K.dt(new Date(c.started_at * 1000).toISOString())} · ${d.messages.length} messages${c.engine ? " · " + esc(c.engine) : ""}</p></div>
      <div class="kb-out">${d.messages.map(x => `<div class="bubble ${x.role === "user" ? "me" : "bot"}">${esc(x.text).replace(/\n/g, "<br>")}</div>`).join("") || '<p class="muted">No messages.</p>'}</div>
      <div class="row editor-foot"><button type="button" class="btn btn-ghost danger" data-cvdel><i class="bi bi-trash"></i>Delete conversation</button><span class="spacer"></span><button type="button" class="btn btn-ghost" data-cvx>Close</button></div></div>`, { wide: true });
    m.el.querySelector("[data-cvx]").onclick = m.close;
    m.el.querySelector("[data-cvdel]").onclick = () => K.confirm("Delete this conversation?", "The messages are removed from the server. This can't be undone.", () => { m.close(); K.api("DELETE", `/api/admin/chat/conversations/${encodeURIComponent(c.id)}`, null, () => UI.toast("Conversation deleted", "ok")); }, { label: "Delete" });
  };
  const convoLoad = async (root, offset = 0) => {
    const body = root.querySelector("#cv-rows"); if (!body) return;
    let r; try { r = await Sync.api("GET", `/api/admin/chat/conversations?limit=${CV_PAGE}&offset=${offset}`); }
    catch (e) { body.innerHTML = `<tr><td colspan="4" class="subtle">${esc(e.message)}</td></tr>`; return; }
    root.querySelector("#cv-count").textContent = `${r.total} saved`;
    body.innerHTML = r.conversations.map(c => `<tr><td><b style="font-weight:600">${esc(convoWho(c))}</b><div class="subtle">${K.dt(new Date(c.started_at * 1000).toISOString())}</div></td><td class="subtle">${K.ago(new Date(c.last_at * 1000).toISOString())}</td><td class="r">${c.message_count}</td><td class="r"><button class="btn btn-ghost btn-sm" data-cv="${esc(c.id)}">View</button></td></tr>`).join("")
      + (r.total > offset + CV_PAGE || offset ? `<tr><td colspan="4"><div class="row" style="justify-content:flex-end;gap:6px">${offset ? '<button class="btn btn-ghost btn-sm" data-cvp>Newer</button>' : ""}${r.total > offset + CV_PAGE ? '<button class="btn btn-ghost btn-sm" data-cvn>Older</button>' : ""}</div></td></tr>` : "")
      || K.emptyRow(4, "No conversations yet.");
    body.querySelectorAll("[data-cv]").forEach(b => b.onclick = () => convoOpen(r.conversations.find(c => c.id === b.dataset.cv)));
    body.querySelector("[data-cvn]")?.addEventListener("click", () => convoLoad(root, offset + CV_PAGE));
    body.querySelector("[data-cvp]")?.addEventListener("click", () => convoLoad(root, Math.max(0, offset - CV_PAGE)));
  };
  D.mount_ai = root => {
    const f = root.querySelector("#ai-form"); K.bindForm(f);
    const prev = () => { const v = K.read(f, AIF), r = db().catalog.rooms.find(x => x.active !== false); f.querySelector("#ai-prev").innerHTML = `<i class="bi bi-info-circle"></i><span>With these limits, ${esc(r.name)} (base ${money(r.base)}) can be priced between <b>${money(Math.round(r.base * (1 - (v.floor || 0) / 100)))}</b> and <b>${money(Math.round(r.base * (1 + (v.ceiling || 0) / 100)))}</b>.</span>`; };
    f.querySelectorAll("#f-floor,#f-ceiling").forEach(i => i.oninput = prev); prev();
    f.onsubmit = e => { e.preventDefault(); const v = K.read(f, AIF), miss = K.need(v, AIF); if (miss) { f.querySelector("[data-err]").textContent = miss; return; } if (v.mediumRisk >= v.highRisk) { f.querySelector("[data-err]").textContent = "Medium risk must start below high risk."; return; }
      Object.assign(set().ai, v); Config.apply(); db().bookings.forEach(b => delete b.risk); K.commit("Changed AI settings", `${v.backend ? "Flask" : "demo"} models · price −${v.floor}%/+${v.ceiling}% · risk ${v.mediumRisk}/${v.highRisk}%`); UI.toast("AI settings saved", "ok"); K.refresh(); };
    root.querySelector("#ai-test").onclick = async () => { const out = root.querySelector("#ai-res"), url = f.querySelector("#f-baseUrl").value.trim().replace(/\/$/, ""); out.innerHTML = UI.spinner("Checking");
      try { const c = new AbortController(), t = setTimeout(() => c.abort(), 3500); const r = await fetch(url + "/forecast-food", { signal: c.signal }); clearTimeout(t); out.innerHTML = r.ok ? `<span style="color:var(--success)"><i class="bi bi-check-circle"></i> Connected (${r.status})</span>` : `<span style="color:var(--error)">Server replied ${r.status}</span>`; }
      catch (er) { out.innerHTML = `<span style="color:var(--error)"><i class="bi bi-x-circle"></i> Can't reach ${esc(url)}. Demo models stay in use.</span>`; } };
    if (K.live()) convoLoad(root);
    root.querySelector("#kb-new").onclick = () => kbEditor(null);
    root.querySelectorAll("[data-kb]").forEach(b => b.onclick = () => kbEditor(db().kb.find(k => k.id === b.dataset.kb)));
    root.querySelector("#kb-try").onsubmit = e => { e.preventDefault(); const q = root.querySelector("#kb-q").value.trim(); if (!q) return; const r = Models.chat(q, {}); root.querySelector("#kb-out").innerHTML = `<div class="bubble me">${esc(q)}</div><div class="bubble bot">${esc(r.reply).replace(/\n/g, "<br>")}</div>`; };
  };

  // ============================================================ AUDIT LOG
  D.audit = () => {
    const st = K.st("audit", { q: "", who: "all" }), who = [...new Set(db().audit.map(a => a.by))];
    return `<div class="box"><div class="box-h"><div class="row">${K.search("au-q", "Search actions", st.q)}<select class="input sel-sm" id="au-who" aria-label="Staff"><option value="all">Everyone</option>${who.map(w => `<option ${st.who === w ? "selected" : ""}>${esc(w)}</option>`).join("")}</select></div><button class="btn btn-ghost btn-sm" id="au-csv"><i class="bi bi-download"></i>Export</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Staff</th><th>Action</th><th>Detail</th></tr></thead><tbody id="au-rows"></tbody></table></div></div>`;
  };
  D.mount_audit = root => {
    const st = K.st("audit", {});
    const list = () => { const q = st.q.toLowerCase(); return db().audit.filter(a => (st.who === "all" || a.by === st.who) && (!q || (a.action + " " + a.detail + " " + a.by).toLowerCase().includes(q))); };
    const draw = () => { root.querySelector("#au-rows").innerHTML = list().slice(0, 300).map(a => `<tr><td class="subtle" style="white-space:nowrap">${K.dt(a.at)}<div style="font-size:.72rem">${K.ago(a.at)}</div></td><td><b style="font-weight:600">${esc(a.by)}</b><div class="subtle">${esc(a.role || "")}</div></td><td>${esc(a.action)}</td><td class="subtle">${esc(a.detail || "")}</td></tr>`).join("") || K.emptyRow(4, "Nothing logged yet."); };
    root.querySelector("#au-q").oninput = e => { st.q = e.target.value; draw(); };
    root.querySelector("#au-who").onchange = e => { st.who = e.target.value; draw(); };
    root.querySelector("#au-csv").onclick = () => K.csv("audit-log.csv", [["When", "Staff", "Role", "Action", "Detail"], ...list().map(a => [a.at, a.by, a.role, a.action, a.detail])]);
    draw();
  };
})();
