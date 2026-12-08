/* Stay&Dine staff console — shared building blocks: forms, editors, confirm dialogs, exports, audit logging */
(function () {
  const { esc, money2 } = UI;
  const K = window.AK = { state: {} };
  K.today = () => Store.util.iso(Store.util.today());
  K.me = () => Store.user();
  K.st = (sec, def) => K.state[sec] || (K.state[sec] = { ...def });
  K.refresh = () => window.App.route();
  K.commit = (action, detail) => { Store.log(action, detail); Store.save(); };
  // Connected to the backend? Then bookings, check-in/out, accounts, staff and money go through checked server endpoints
  // (the server writes the audit log); offline the console keeps its original localStorage behaviour.
  K.live = () => !!(window.Sync && Sync.online);
  K.api = async (method, path, body, done) => {
    try { const r = await Sync.api(method, path, body); try { await Sync.refresh(); } catch (e) { } K.refresh(); if (done) done(r); return r; }
    catch (e) { UI.toast(esc(e.message), "bad"); return null; }
  };
  // same, for editor saves: resolves to the server's error message (shown in the form) or to nothing on success
  K.apiSave = async (method, path, body, done) => {
    try { const r = await Sync.api(method, path, body); try { await Sync.refresh(); } catch (e) { } K.refresh(); if (done) done(r); return ""; }
    catch (e) { return e.message; }
  };

  K.IMAGES = ["hero", "pool", "resto", "room_deluxe_king", "room_twin_garden", "room_ocean_king", "room_heritage", "room_exec_suite", "room_signature_suite",
    "dish_burrata", "dish_soup", "dish_prawns", "dish_garden_salad", "dish_steak", "dish_salmon", "dish_tagliatelle", "dish_curry", "dish_biryani", "dish_burger",
    "dish_pizza", "dish_ramen", "dish_lava_cake", "dish_cheesecake", "dish_berry_cake", "dish_latte", "dish_mocktail", "dish_lavender"].map(n => "assets/img/" + n + ".jpg");

  // ---------- form fields ----------
  // f = { k, l: label, t: text|number|email|tel|date|time|password|select|textarea|check|switch|multi|img|money|pct, o: options, full, ph, min, max, step, hint, req }
  const opt = o => Array.isArray(o) ? [o[0], o[1] ?? o[0]] : [o, o];
  K.field = (f, v) => {
    const id = "f-" + f.k, t = f.t || "text", lab = `<label for="${id}">${esc(f.l)}${f.req ? ' <span style="color:var(--error)">*</span>' : ""}</label>`;
    const hint = f.hint ? `<span class="subtle" style="font-size:.76rem">${f.hint}</span>` : "";
    const wrap = inner => `<div class="field ${f.full || t === "textarea" || t === "multi" || t === "img" ? "full" : ""}" data-fk="${f.k}">${inner}${hint}</div>`;
    if (t === "select") return wrap(lab + `<select class="input" id="${id}" name="${f.k}">${(f.o || []).map(opt).map(([a, b]) => `<option value="${esc(a)}" ${String(v ?? "") === String(a) ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`);
    if (t === "textarea") return wrap(lab + `<textarea class="input" id="${id}" name="${f.k}" rows="${f.rows || 3}" placeholder="${esc(f.ph || "")}">${esc(v ?? "")}</textarea>`);
    if (t === "check" || t === "switch") return wrap(`<label class="sw-row" for="${id}"><span class="sw"><input type="checkbox" id="${id}" name="${f.k}" ${v ? "checked" : ""}><span></span></span><span>${esc(f.l)}</span></label>`);
    if (t === "multi") return wrap(`<label>${esc(f.l)}</label><div class="multi" id="${id}">${(f.o || []).map(opt).map(([a, b]) => `<label class="chip ${(v || []).includes(a) ? "on" : ""}"><input type="checkbox" value="${esc(a)}" ${(v || []).includes(a) ? "checked" : ""} hidden>${b}</label>`).join("")}</div>`);
    if (t === "img") return wrap(`${lab}<div class="img-pick"><img src="${esc(v || K.IMAGES[0])}" alt="" id="${id}-prev"><div class="stack" style="gap:8px;flex:1;min-width:0">
        <select class="input" id="${id}-sel">${K.IMAGES.map(p => `<option value="${p}" ${p === v ? "selected" : ""}>${p.split("/").pop().replace(".jpg", "").replace(/_/g, " ")}</option>`).join("")}${v && !K.IMAGES.includes(v) ? `<option value="${esc(v)}" selected>Uploaded image</option>` : ""}</select>
        <label class="btn btn-ghost btn-sm" style="align-self:flex-start"><i class="bi bi-upload"></i>Upload photo<input type="file" accept="image/*" hidden id="${id}-file"></label></div>
        <input type="hidden" name="${f.k}" id="${id}" value="${esc(v || K.IMAGES[0])}"></div>`);
    const it = t === "money" || t === "pct" ? "number" : t;
    const input = `<input class="input" id="${id}" name="${f.k}" type="${it}" value="${esc(v ?? "")}" placeholder="${esc(f.ph || "")}" ${f.min != null ? `min="${f.min}"` : ""} ${f.max != null ? `max="${f.max}"` : ""} ${f.step != null ? `step="${f.step}"` : t === "money" ? 'step="0.01"' : ""} ${t === "password" ? 'autocomplete="new-password"' : ""}>`;
    return wrap(lab + (t === "money" ? `<div class="input-icon"><i class="bi bi-currency-dollar"></i>${input}</div>` : t === "pct" ? `<div class="input-suffix">${input}<span>%</span></div>` : input));
  };
  K.form = (fields, vals = {}) => `<div class="form-grid">${fields.map(f => f.sec ? `<div class="full form-sec">${esc(f.sec)}</div>` : K.field(f, vals[f.k])).join("")}</div>`;
  K.bindForm = root => {
    root.querySelectorAll(".multi .chip input").forEach(i => i.onchange = () => i.closest(".chip").classList.toggle("on", i.checked));
    root.querySelectorAll(".img-pick").forEach(box => {
      const hid = box.querySelector("input[type=hidden]"), prev = box.querySelector("img"), sel = box.querySelector("select"), file = box.querySelector("input[type=file]");
      sel.onchange = () => { hid.value = sel.value; prev.src = sel.value; };
      file.onchange = () => { const f = file.files[0]; if (!f) return; K.shrink(f, 900).then(url => { hid.value = url; prev.src = url; let o = sel.querySelector("option[data-up]"); if (!o) { o = new Option("Uploaded image", url); o.dataset.up = 1; sel.appendChild(o); } o.value = url; sel.value = url; }).catch(() => UI.toast("Couldn't read that image", "bad")); };
    });
  };
  K.shrink = (file, max) => new Promise((ok, bad) => {
    const r = new FileReader(); r.onerror = bad;
    r.onload = () => { const img = new Image(); img.onerror = bad; img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", .8)); }; img.src = r.result; };
    r.readAsDataURL(file);
  });
  K.read = (root, fields) => {
    const v = {};
    fields.filter(f => f.k).forEach(f => {
      const t = f.t || "text", el = root.querySelector("#f-" + f.k);
      if (!el) return;
      if (t === "check" || t === "switch") v[f.k] = el.checked;
      else if (t === "multi") v[f.k] = [...el.querySelectorAll("input:checked")].map(i => i.value);
      else if (t === "number" || t === "money" || t === "pct") v[f.k] = el.value === "" ? null : +el.value;
      else v[f.k] = el.value.trim();
    });
    return v;
  };
  K.need = (v, fields) => { const miss = fields.filter(f => f.req && (v[f.k] === "" || v[f.k] == null)); return miss.length ? `Please fill in ${miss.map(f => f.l.toLowerCase()).join(", ")}.` : ""; };

  // ---------- editor modal ----------
  K.editor = ({ title, sub = "", fields, vals = {}, save, del, saveLabel = "Save changes", wide = true, extra = "", onMount }) => {
    const m = UI.modal(`<form class="stack editor" novalidate style="gap:18px"><div><h2>${esc(title)}</h2>${sub ? `<p class="muted" style="margin-top:4px">${sub}</p>` : ""}</div>
      ${K.form(fields, vals)}${extra}<div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
      <div class="row editor-foot">${del ? `<button type="button" class="btn btn-ghost danger" data-del><i class="bi bi-trash"></i>${esc(del.label || "Delete")}</button>` : ""}<span class="spacer"></span><button type="button" class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" type="submit"><i class="bi bi-check2"></i>${esc(saveLabel)}</button></div></form>`, { wide });
    const f = m.el.querySelector("form"), err = f.querySelector("[data-err]");
    K.bindForm(f);
    f.querySelector("[data-cancel]").onclick = m.close;
    f.onsubmit = e => {
      e.preventDefault(); const v = K.read(f, fields), miss = K.need(v, fields);
      if (miss) { err.textContent = miss; return; }
      const r = save(v, f);
      if (r && typeof r.then === "function") {      // server-backed save: keep the editor open until the server answers
        const btn = f.querySelector("[type=submit]"); btn.disabled = true; err.textContent = "";
        r.then(x => { btn.disabled = false; if (typeof x === "string" && x) err.textContent = x; else m.close(); }, e => { btn.disabled = false; err.textContent = e.message; });
        return;
      }
      if (typeof r === "string" && r) { err.textContent = r; return; }
      m.close();
    };
    if (del) f.querySelector("[data-del]").onclick = () => K.confirm(del.title || "Delete this item?", del.text || "This can't be undone.", () => { del.run(); m.close(); }, { label: del.label || "Delete" });
    onMount && onMount(f, m);
    return m;
  };

  K.confirm = (title, text, yes, { label = "Confirm", danger = true } = {}) => {
    const m = UI.modal(`<div class="stack" style="gap:14px"><h2>${esc(title)}</h2><p class="muted">${text}</p><div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-n>Cancel</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-y>${esc(label)}</button></div></div>`);
    m.el.querySelector("[data-n]").onclick = m.close;
    m.el.querySelector("[data-y]").onclick = () => { m.close(); yes(); };
  };

  // ---------- exports ----------
  K.download = (name, text, type = "text/plain") => {
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); UI.toast(`${esc(name)} downloaded`, "ok"); }
    catch (e) { UI.toast("Downloads aren't available in this preview", "bad"); }
  };
  K.csv = (name, rows) => K.download(name, rows.map(r => r.map(c => { const s = String(c ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n"), "text/csv");

  // ---------- small view helpers ----------
  K.search = (id, ph, val = "") => `<div class="input-icon a-search"><i class="bi bi-search"></i><input class="input" id="${id}" type="search" placeholder="${esc(ph)}" value="${esc(val)}" aria-label="${esc(ph)}"></div>`;
  K.seg = (id, items, cur) => `<div class="seg" id="${id}">${items.map(it => { const [v, l] = opt(it); return `<button class="${String(v) === String(cur) ? "on" : ""}" data-v="${esc(v)}">${l}</button>`; }).join("")}</div>`;
  K.bindSeg = (root, id, fn) => root.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { root.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle("on", x === b)); fn(b.dataset.v); });
  K.tabs = (sec, items, cur) => `<div class="a-tabs" role="tablist">${items.map(([v, i, l, n]) => `<button role="tab" class="${v === cur ? "on" : ""}" data-tab="${v}" aria-selected="${v === cur}"><i class="bi ${i}"></i>${l}${n ? `<span class="cnt">${n}</span>` : ""}</button>`).join("")}</div>`;
  K.bindTabs = (root, sec) => root.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { K.st(sec, {}).tab = b.dataset.tab; K.refresh(); });
  K.empty = (text, icon = "bi-inbox") => `<div class="empty" style="padding:40px 16px"><span class="ico"><i class="bi ${icon}"></i></span><span>${text}</span></div>`;
  K.emptyRow = (cols, text) => `<tr><td colspan="${cols}">${K.empty(text)}</td></tr>`;
  K.sw = (attr, on, label = "") => `<label class="sw" title="${esc(label)}"><input type="checkbox" ${attr} ${on ? "checked" : ""} aria-label="${esc(label)}"><span></span></label>`;
  K.money = money2;
  K.hk = st => `<span class="badge ${({ Clean: "b-ok", Inspected: "b-blue", Dirty: "b-warn", "Out of order": "b-bad", Occupied: "b-ai" })[st] || "b-gray"}">${esc(st)}</span>`;
  K.avatar = n => `<span class="avatar" style="background:var(--blue-50);color:var(--blue)">${UI.initials(n)}</span>`;
  K.ago = isoS => { const m = Math.round((Date.now() - new Date(isoS)) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
  K.dt = isoS => isoS ? new Date(isoS).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  K.sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);

  // ---------- guests (derived from accounts, bookings, orders, reservations) ----------
  K.guests = () => {
    const db = Store.db, map = new Map();
    const touch = (id, name) => { if (!id || id === "anon") return null; if (!map.has(id)) map.set(id, { id, name, email: "", stays: [], orders: [], res: [], reviews: [] }); const g = map.get(id); if (!g.name) g.name = name; return g; };
    db.users.filter(u => u.role !== "admin").forEach(u => { const g = touch(u.id, u.name); g.email = u.email; g.account = true; g.joined = u.joined; });
    db.bookings.forEach(b => touch(b.userId, b.guestName)?.stays.push(b));
    db.orders.forEach(o => touch(o.userId, o.guestName)?.orders.push(o));
    db.reservations.forEach(r => touch(r.userId, r.guestName)?.res.push(r));
    db.reviews.forEach(r => map.get(r.userId)?.reviews.push(r));
    return [...map.values()].map(g => {
      const meta = db.guestMeta[g.id] || {};
      const live = g.stays.filter(b => b.status !== "Cancelled");
      const nights = K.sum(live, b => Store.util.nights(b.checkIn, b.checkOut));
      const spend = K.sum(live, b => Store.util.nights(b.checkIn, b.checkOut) * b.rate) + K.sum(g.orders.filter(o => o.status !== "Cancelled"), Store.orderTotal);
      const last = [...g.stays.map(b => b.checkIn), ...g.orders.map(o => o.created.slice(0, 10))].sort().at(-1) || g.joined || "";
      const inHouse = g.stays.find(b => b.status === "Checked in");
      // a balance is "due" once the guest has stayed, eaten or been charged; future bookings alone aren't outstanding
      const started = g.stays.some(b => !b.paid && ["Checked in", "Checked out"].includes(b.status)) || g.orders.some(o => !o.paid && o.status !== "Cancelled") || db.adjustments.some(a => a.userId === g.id && !a.paid);
      return { ...g, meta, nights, spend, last, inHouse, balance: started ? Store.bill(g.id).total : 0, email: g.email || meta.email || "", phone: meta.phone || "" };
    });
  };

  // ---------- notifications (computed live) ----------
  K.alerts = () => {
    const db = Store.db, a = db.settings.alerts, out = [], t = K.today();
    if (a.newOrder) db.orders.filter(o => o.status === "Received").forEach(o => out.push({ at: o.created, icon: "bi-receipt", kind: "gold", text: `New ${o.mode.toLowerCase()} order ${o.id} from ${o.guestName}`, href: "#/admin/orders", sec: "orders" }));
    if (a.lowStock) db.inventory.filter(i => i.stock < i.par * .5).forEach(i => out.push({ at: new Date(Date.now() - 18e5).toISOString(), icon: "bi-box-seam", kind: "bad", text: `${i.name} is low: ${i.stock} ${i.unit} left (par ${i.par})`, href: "#/admin/inventory", sec: "inventory" }));
    if (a.highRisk) db.bookings.filter(b => b.status === "Confirmed" && b.risk?.level === "High" && b.checkIn <= Store.util.iso(Store.util.addDays(Store.util.today(), 7))).forEach(b => out.push({ at: b.created + "T09:00:00", icon: "bi-shield-exclamation", kind: "warn", text: `High cancellation risk: ${b.guestName}, arriving ${UI.date(b.checkIn)}`, href: "#/admin/bookings", sec: "bookings" }));
    if (a.negativeReview) db.reviews.filter(r => r.sentiment?.label === "Negative" && !r.reply && !r.hidden).forEach(r => out.push({ at: r.date + "T10:00:00", icon: "bi-emoji-frown", kind: "bad", text: `Negative review from ${r.name} needs a reply`, href: "#/admin/reviews", sec: "reviews" }));
    if (a.dirtyArrival) db.bookings.filter(b => b.status === "Confirmed" && b.checkIn === t).forEach(b => { const u = db.units.find(x => x.no === b.roomNo); if (u && u.hk === "Dirty") out.push({ at: new Date().toISOString(), icon: "bi-stars", kind: "warn", text: `Room ${u.no} is dirty and ${b.guestName} arrives today`, href: "#/admin/housekeeping", sec: "housekeeping" }); });
    return out.filter(n => Store.can(n.sec)).sort((x, y) => y.at.localeCompare(x.at));
  };
})();
