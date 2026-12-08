/* Stay&Dine staff console — catalogue management: Menu, Room types & amenities, Inventory/suppliers/purchase orders, Pricing */
(function () {
  const D = window.Admin, K = window.AK;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const db = () => Store.db;
  const cat = () => db().catalog;
  const slug = (s, taken) => { let b = String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item", id = b, i = 2; while (taken(id)) id = b + "-" + i++; return id; };
  const live = () => { Store.applyCatalog(); };

  // ============================================================ MENU
  const dishFields = () => [
    { k: "name", l: "Dish name", req: true }, { k: "cat", l: "Category", t: "select", o: cat().categories },
    { k: "price", l: "Price", t: "money", min: 0, req: true }, { k: "prep", l: "Prep time (minutes)", t: "number", min: 1, max: 120 },
    { k: "desc", l: "Menu description", t: "textarea", req: true }, { k: "img", l: "Photo", t: "img" },
    { k: "veg", l: "Vegetarian", t: "switch" }, { k: "spicy", l: "Spicy", t: "switch" }, { k: "popular", l: "Show “Popular” badge", t: "switch" }, { k: "rating", l: "Display rating", t: "number", min: 1, max: 5, step: .1 },
    { k: "active", l: "On the menu (visible to guests)", t: "switch" }, { k: "soldOut", l: "Sold out today", t: "switch" }
  ];
  K.dishEditor = d => {
    const isNew = !d;
    K.editor({ title: isNew ? "Add dish" : d.name, sub: isNew ? "New dishes appear on the guest menu straight away." : "Changes show on the guest menu and AI picks immediately.",
      fields: dishFields(), vals: d || { cat: cat().categories[0], prep: 12, rating: 4.5, active: true, img: K.IMAGES.find(x => x.includes("dish_")) },
      del: isNew ? null : { label: "Delete dish", title: `Delete ${d.name}?`, text: "Dishes that appear on past orders are archived (hidden) instead, so bills and reports stay correct.", run: () => {
        if (db().orders.some(o => o.items.some(it => it.id === d.id))) { d.active = false; K.commit("Archived dish", d.name); UI.toast(`${esc(d.name)} has order history, so it was hidden instead`, "ok"); }
        else { cat().dishes.splice(cat().dishes.indexOf(d), 1); K.commit("Deleted dish", d.name); UI.toast(`${esc(d.name)} deleted`); }
        live(); Store.save(); K.refresh(); } },
      save(v) {
        if (v.price <= 0) return "Price must be more than zero.";
        if (isNew) { const id = slug(v.name, x => cat().dishes.some(y => y.id === x)); cat().dishes.push({ id, ...v, rating: v.rating || 4.5 }); db().sales[id] = db().sales[id] || []; K.commit("Added dish", `${v.name} · ${money(v.price)}`); UI.toast(`${esc(v.name)} added to the menu`, "ok"); }
        else { const was = d.price; Object.assign(d, v); K.commit("Updated dish", `${d.name}${was !== d.price ? ` · ${money(was)} → ${money(d.price)}` : ""}`); UI.toast(`${esc(d.name)} saved`, "ok"); }
        live(); Store.save(); K.refresh();
      } });
  };
  const categoriesEditor = () => {
    const draw = m => {
      m.el.querySelector("#cat-list").innerHTML = cat().categories.map((c, i) => { const n = cat().dishes.filter(d => d.cat === c).length;
        return `<div class="cat-row"><input class="input" value="${esc(c)}" data-cn="${i}" aria-label="Category name"><span class="subtle">${n} dish${n === 1 ? "" : "es"}</span><button class="icon-btn" data-up="${i}" ${i ? "" : "disabled"} aria-label="Move up"><i class="bi bi-arrow-up"></i></button><button class="icon-btn" data-dn="${i}" ${i < cat().categories.length - 1 ? "" : "disabled"} aria-label="Move down"><i class="bi bi-arrow-down"></i></button><button class="icon-btn" data-rm="${i}" ${n ? "disabled title='Move its dishes first'" : ""} aria-label="Remove"><i class="bi bi-trash"></i></button></div>`; }).join("");
      const C = cat().categories;
      m.el.querySelectorAll("[data-cn]").forEach(i => i.onchange = () => { const old = C[+i.dataset.cn], nv = i.value.trim(); if (!nv || C.includes(nv)) { i.value = old; return; } cat().dishes.forEach(d => { if (d.cat === old) d.cat = nv; }); C[+i.dataset.cn] = nv; K.commit("Renamed category", `${old} → ${nv}`); draw(m); });
      m.el.querySelectorAll("[data-up]").forEach(b => b.onclick = () => { const i = +b.dataset.up; [C[i - 1], C[i]] = [C[i], C[i - 1]]; Store.save(); draw(m); });
      m.el.querySelectorAll("[data-dn]").forEach(b => b.onclick = () => { const i = +b.dataset.dn; [C[i + 1], C[i]] = [C[i], C[i + 1]]; Store.save(); draw(m); });
      m.el.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { const c = C.splice(+b.dataset.rm, 1)[0]; K.commit("Removed category", c); draw(m); });
    };
    const m = UI.modal(`<div class="stack" style="gap:16px"><div><h2>Menu categories</h2><p class="muted">The order here is the order of the tabs on the guest menu.</p></div><div id="cat-list" class="stack" style="gap:8px"></div>
      <form class="row" id="cat-add"><input class="input" style="flex:1" placeholder="New category, e.g. Breakfast" id="cat-new" aria-label="New category"><button class="btn btn-ghost"><i class="bi bi-plus-lg"></i>Add</button></form></div>`, { onClose: () => K.refresh() });
    m.el.querySelector("#cat-add").onsubmit = e => { e.preventDefault(); const v = m.el.querySelector("#cat-new").value.trim(); if (!v || cat().categories.includes(v)) return; cat().categories.push(v); K.commit("Added category", v); m.el.querySelector("#cat-new").value = ""; draw(m); };
    draw(m);
  };
  D.menu = () => {
    const st = K.st("menu", { c: "All", q: "" }), Ds = cat().dishes;
    return `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-journal-text"></i>On the menu</span><span class="v">${Ds.filter(d => d.active !== false).length}</span><span class="d subtle">${cat().categories.length} categories</span></div>
      <div class="stat"><span class="k"><i class="bi bi-slash-circle" style="color:var(--warn)"></i>Sold out today</span><span class="v">${Ds.filter(d => d.soldOut && d.active !== false).length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-eye-slash"></i>Hidden / archived</span><span class="v">${Ds.filter(d => d.active === false).length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-tag"></i>Average price</span><span class="v">${money2(K.sum(Ds, d => d.price) / Ds.length)}</span></div></div>
    <div class="box"><div class="box-h"><div class="row">${K.search("mn-q", "Search dishes", st.q)}${K.seg("mn-c", ["All", ...cat().categories], st.c)}</div>
      <div class="row"><button class="btn btn-ghost btn-sm" id="mn-cats"><i class="bi bi-list-nested"></i>Categories</button><button class="btn btn-ghost btn-sm" id="mn-restock"><i class="bi bi-arrow-counterclockwise"></i>Clear sold-out</button><button class="btn btn-ghost btn-sm" id="mn-csv"><i class="bi bi-download"></i>Export</button><button class="btn btn-primary btn-sm" id="mn-new"><i class="bi bi-plus-lg"></i>Add dish</button></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dish</th><th>Category</th><th class="r">Price</th><th>Labels</th><th class="r">Sold (14 d)</th><th>On menu</th><th>Sold out</th><th></th></tr></thead><tbody id="mn-rows"></tbody></table></div></div>`;
  };
  D.mount_menu = root => {
    const st = K.st("menu", {});
    const draw = () => {
      const q = st.q.toLowerCase(), L = cat().dishes.filter(d => (st.c === "All" || d.cat === st.c) && (!q || (d.name + " " + d.desc).toLowerCase().includes(q)));
      root.querySelector("#mn-rows").innerHTML = L.map(d => `<tr class="${d.active === false ? "muted-row" : ""}"><td><div class="row" style="gap:12px;flex-wrap:nowrap"><img src="${esc(d.img)}" alt="" class="thumb"><div style="min-width:0"><b style="font-weight:600">${esc(d.name)}</b><div class="subtle clamp1">${esc(d.desc)}</div></div></div></td>
        <td class="subtle">${esc(d.cat)}</td><td class="r"><b>${money(d.price)}</b><div class="subtle">${d.prep} min</div></td><td style="white-space:nowrap">${d.veg ? '<span class="badge b-ok">Veg</span> ' : ""}${d.spicy ? '<span class="badge b-bad">Spicy</span> ' : ""}${d.popular ? '<span class="badge b-ai">Popular</span>' : ""}</td>
        <td class="r num">${K.sum(db().sales[d.id] || [])}</td><td>${K.sw(`data-act="${d.id}"`, d.active !== false, "On the menu")}</td><td>${K.sw(`data-so="${d.id}"`, d.soldOut, "Sold out")}</td><td class="r"><button class="icon-btn" data-ed="${d.id}" aria-label="Edit ${esc(d.name)}"><i class="bi bi-pencil-square"></i></button></td></tr>`).join("") || K.emptyRow(8, "No dishes match.");
      const by = id => cat().dishes.find(x => x.id === id);
      root.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => K.dishEditor(by(b.dataset.ed)));
      root.querySelectorAll("[data-act]").forEach(i => i.onchange = () => { const d = by(i.dataset.act); d.active = i.checked; live(); K.commit(i.checked ? "Showed dish" : "Hid dish", d.name); UI.toast(`${esc(d.name)} ${i.checked ? "is back on" : "removed from"} the guest menu`, "ok"); draw(); });
      root.querySelectorAll("[data-so]").forEach(i => i.onchange = () => { const d = by(i.dataset.so); d.soldOut = i.checked; if (i.checked) db().cart = db().cart.filter(x => x.id !== d.id); K.commit(i.checked ? "Marked sold out" : "Back in stock", d.name); UI.toast(`${esc(d.name)} ${i.checked ? "marked sold out" : "available again"}`, "ok"); });
    };
    root.querySelector("#mn-q").oninput = e => { st.q = e.target.value; draw(); };
    K.bindSeg(root, "mn-c", v => { st.c = v; draw(); });
    root.querySelector("#mn-new").onclick = () => K.dishEditor(null);
    root.querySelector("#mn-cats").onclick = categoriesEditor;
    root.querySelector("#mn-restock").onclick = () => { const L = cat().dishes.filter(d => d.soldOut); L.forEach(d => d.soldOut = false); K.commit("Cleared sold-out", `${L.length} dishes`); UI.toast(L.length ? `${L.length} dishes available again` : "Nothing is sold out", "ok"); K.refresh(); };
    root.querySelector("#mn-csv").onclick = () => K.csv("menu.csv", [["ID", "Name", "Category", "Price", "Prep min", "Veg", "Spicy", "Popular", "On menu", "Sold out", "Description"], ...cat().dishes.map(d => [d.id, d.name, d.cat, d.price, d.prep, d.veg, d.spicy, d.popular, d.active !== false, !!d.soldOut, d.desc])]);
    draw();
  };

  // ============================================================ ROOM TYPES & AMENITIES
  const syncUnits = (r, prevCount) => {
    const mine = db().units.filter(u => u.roomId === r.id), want = r.units || 0;
    if (want > mine.length) { const have = new Set(mine.map(u => u.no)); Store.buildUnits(r).filter(u => !have.has(u.no)).slice(0, want - mine.length).forEach(u => db().units.push(u)); return ""; }
    if (want < mine.length) {
      const t = K.today(), busy = new Set(db().bookings.filter(b => b.roomId === r.id && !["Cancelled", "Checked out"].includes(b.status) && b.checkOut >= t).map(b => b.roomNo));
      const removable = mine.filter(u => !busy.has(u.no)).sort((a, b) => +b.no - +a.no).slice(0, mine.length - want);
      if (removable.length < mine.length - want) { r.units = prevCount; return `Only ${removable.length} rooms are free of upcoming bookings, so the count can go down to ${mine.length - removable.length} at most.`; }
      const drop = new Set(removable.map(u => u.no)); db().units = db().units.filter(u => !(u.roomId === r.id && drop.has(u.no)));
    }
    return "";
  };
  const roomEditor = r => {
    const isNew = !r, A = cat().amenities;
    K.editor({ title: isNew ? "Add room type" : r.name, sub: isNew ? "Physical rooms are numbered from the floor (e.g. floor 6 → 601, 602…)." : `${db().units.filter(u => u.roomId === r.id).length} physical rooms on floor ${r.floor}`,
      fields: [{ k: "name", l: "Name", req: true }, { k: "type", l: "Class", t: "select", o: ["Standard", "Deluxe", "Suite", "Family", "Accessible"] }, { k: "base", l: "Base rate per night", t: "money", min: 1, req: true }, { k: "guests", l: "Max guests", t: "number", min: 1, max: 10, req: true },
        { k: "bed", l: "Beds", ph: "1 King bed" }, { k: "size", l: "Size (m²)", t: "number", min: 5 }, { k: "floor", l: "Floor", t: "number", min: 1, max: 60, req: true, hint: isNew ? "" : "Changing the floor doesn't renumber existing rooms." }, { k: "units", l: "Number of rooms", t: "number", min: 0, max: 99, req: true },
        { k: "desc", l: "Description", t: "textarea", req: true }, { k: "img", l: "Main photo", t: "img" },
        { k: "amenities", l: "Amenities", t: "multi", o: Object.entries(A).map(([k, [i, l]]) => [k, `<i class="bi ${i}"></i>${esc(l)}`]) },
        { k: "active", l: "Bookable on the website", t: "switch" }],
      vals: r || { type: "Deluxe", guests: 2, size: 32, floor: 3, units: 10, active: true, amenities: ["wifi", "ac", "tv"], img: K.IMAGES[3], bed: "1 King bed" },
      del: isNew ? null : { label: "Delete room type", text: "Types with booking history are hidden from the website instead of deleted.", run: () => {
        if (db().bookings.some(b => b.roomId === r.id)) { r.active = false; K.commit("Hid room type", r.name); UI.toast(`${esc(r.name)} has bookings, so it was hidden instead`, "ok"); }
        else { cat().rooms.splice(cat().rooms.indexOf(r), 1); db().units = db().units.filter(u => u.roomId !== r.id); K.commit("Deleted room type", r.name); UI.toast(`${esc(r.name)} deleted`); }
        live(); Store.save(); K.refresh(); } },
      save(v) {
        if (isNew) {
          const id = slug(v.name, x => cat().rooms.some(y => y.id === x));
          if (db().units.some(u => u.floor === v.floor)) return `Floor ${v.floor} already has rooms. Choose a free floor so room numbers don't clash.`;
          const nr = { id, ...v, gallery: [v.img.split("/").pop().replace(".jpg", "")], rating: 4.7, reviews: 0 }; cat().rooms.push(nr); syncUnits(nr, 0);
          K.commit("Added room type", `${v.name} · ${v.units} rooms · ${money(v.base)}`); UI.toast(`${esc(v.name)} added with ${v.units} rooms`, "ok");
        } else {
          const prev = r.units, was = r.base; Object.assign(r, v); const e = syncUnits(r, prev); if (e) return e;
          K.commit("Updated room type", `${r.name}${was !== r.base ? ` · base ${money(was)} → ${money(r.base)}` : ""}`); UI.toast(`${esc(r.name)} saved`, "ok");
        }
        live(); Store.save(); K.refresh();
      } });
  };
  const amenityEditor = key => {
    const A = cat().amenities, cur = key ? { key, icon: A[key][0], label: A[key][1] } : { icon: "bi-star" };
    K.editor({ title: key ? "Edit amenity" : "Add amenity", wide: false, sub: 'Icons use <a href="https://icons.getbootstrap.com" target="_blank" rel="noopener">Bootstrap Icons</a> names, e.g. bi-cup-hot.',
      fields: [{ k: "label", l: "Label", req: true, ph: "Balcony" }, { k: "icon", l: "Icon", req: true, ph: "bi-star" }], vals: cur,
      del: key ? { label: "Remove", run: () => { delete A[key]; cat().rooms.forEach(r => r.amenities = r.amenities.filter(x => x !== key)); live(); K.commit("Removed amenity", cur.label); K.refresh(); } } : null,
      save(v) { const k = key || slug(v.label, x => !!A[x]); A[k] = [v.icon.startsWith("bi-") ? v.icon : "bi-" + v.icon, v.label]; live(); K.commit(key ? "Updated amenity" : "Added amenity", v.label); K.refresh(); } });
  };
  D.rooms = () => {
    const st = K.st("rooms", { tab: "types" }), R = cat().rooms, A = cat().amenities;
    if (st.tab === "amenities") return `<div class="box"><div class="box-h">${K.tabs("rooms", [["types", "bi-door-closed", "Room types"], ["amenities", "bi-stars", "Amenities"]], st.tab)}<button class="btn btn-primary btn-sm" id="am-new"><i class="bi bi-plus-lg"></i>Add amenity</button></div>
      <div class="amen-grid">${Object.entries(A).map(([k, [i, l]]) => `<button class="amen-tile" data-am="${k}"><i class="bi ${i}"></i><b>${esc(l)}</b><span class="subtle">${R.filter(r => r.amenities.includes(k)).length} room types</span></button>`).join("")}</div></div>`;
    return `<div class="box"><div class="box-h">${K.tabs("rooms", [["types", "bi-door-closed", "Room types"], ["amenities", "bi-stars", "Amenities"]], st.tab)}<button class="btn btn-primary btn-sm" id="rt-new"><i class="bi bi-plus-lg"></i>Add room type</button></div>
      <div class="rt-grid">${R.map(r => { const n = db().units.filter(u => u.roomId === r.id), ooo = n.filter(u => u.hk === "Out of order").length;
        return `<article class="rt-card ${r.active === false ? "off" : ""}"><div class="ph"><img src="${esc(r.img)}" alt="">${r.active === false ? '<span class="badge b-gray">Hidden from website</span>' : ""}</div><div class="bd">
          <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div style="min-width:0"><b>${esc(r.name)}</b><div class="subtle">${r.type} · ${esc(r.bed)} · ${r.size} m² · up to ${r.guests}</div></div><div style="text-align:right"><b class="num">${money(Store.roomPrice(r))}</b><div class="subtle">base ${money(r.base)}</div></div></div>
          <div class="amen" style="margin:10px 0">${r.amenities.slice(0, 8).map(a => A[a] ? `<span title="${esc(A[a][1])}"><i class="bi ${A[a][0]}"></i></span>` : "").join("")}</div>
          <div class="row" style="justify-content:space-between"><span class="subtle"><i class="bi bi-door-closed"></i> ${n.length} rooms · floor ${r.floor}${ooo ? ` · <span style="color:var(--error)">${ooo} out of order</span>` : ""}</span><div class="row" style="gap:8px">${K.sw(`data-rta="${r.id}"`, r.active !== false, "Bookable")}<button class="btn btn-ghost btn-sm" data-rte="${r.id}"><i class="bi bi-pencil"></i>Edit</button></div></div></div></article>`; }).join("")}</div></div>`;
  };
  D.mount_rooms = root => {
    K.bindTabs(root, "rooms");
    root.querySelector("#rt-new")?.addEventListener("click", () => roomEditor(null));
    root.querySelector("#am-new")?.addEventListener("click", () => amenityEditor(null));
    root.querySelectorAll("[data-am]").forEach(b => b.onclick = () => amenityEditor(b.dataset.am));
    root.querySelectorAll("[data-rte]").forEach(b => b.onclick = () => roomEditor(Store.room(b.dataset.rte)));
    root.querySelectorAll("[data-rta]").forEach(i => i.onchange = () => { const r = Store.room(i.dataset.rta); r.active = i.checked; live(); K.commit(i.checked ? "Opened room type" : "Closed room type", r.name); UI.toast(`${esc(r.name)} ${i.checked ? "is bookable" : "is hidden from the website"}`, "ok"); K.refresh(); });
  };

  // ============================================================ INVENTORY, SUPPLIERS, PURCHASE ORDERS
  const sup = id => db().suppliers.find(s => s.id === id);
  const inv = id => db().inventory.find(i => i.id === id);
  const move = (i, qty, reason, note = "") => { i.stock = Math.max(0, +(i.stock + qty).toFixed(2)); db().stockMoves.unshift({ id: U().uid("MV-"), at: new Date().toISOString(), item: i.id, qty, reason, note, by: K.me()?.name || "" }); if (db().stockMoves.length > 400) db().stockMoves.length = 400; };
  const itemEditor = i => {
    const isNew = !i;
    K.editor({ title: isNew ? "Add stock item" : i.name, sub: "“Used per portion” drives the forecast-based alerts.",
      fields: [{ k: "name", l: "Item name", req: true }, { k: "unit", l: "Unit", t: "select", o: ["portions", "pieces", "kg", "g", "L", "bottles", "boxes"] }, { k: "stock", l: "In stock", t: "number", min: 0, step: .01, req: true }, { k: "par", l: "Par level", t: "number", min: 0, step: .01, req: true, hint: "The quantity you want on hand after a delivery." },
        { k: "use", l: "Used per portion", t: "number", min: 0, step: .01 }, { k: "cost", l: "Cost per unit", t: "money", min: 0 }, { k: "supplier", l: "Supplier", t: "select", o: [["", "None"], ...db().suppliers.map(s => [s.id, s.name])] },
        { k: "dishes", l: "Used in", t: "multi", o: cat().dishes.map(d => [d.id, esc(d.name)]) }],
      vals: i || { unit: "kg", use: 1, stock: 0, par: 10, dishes: [] },
      del: isNew ? null : { label: "Delete item", run: () => { db().inventory = db().inventory.filter(x => x !== i); K.commit("Deleted stock item", i.name); K.refresh(); } },
      save(v) {
        if (isNew) { db().inventory.push({ id: slug(v.name, x => !!inv(x)), ...v }); K.commit("Added stock item", v.name); }
        else { const d = +(v.stock - i.stock).toFixed(2); const { stock, ...rest } = v; Object.assign(i, rest); if (d) move(i, d, "Count correction"); K.commit("Updated stock item", i.name); }
        UI.toast(`${esc(v.name)} saved`, "ok"); K.refresh();
      } });
  };
  const adjust = i => K.editor({ title: `Adjust ${i.name}`, sub: `Currently ${i.stock} ${i.unit}`, wide: false,
    fields: [{ k: "reason", l: "Reason", t: "select", o: ["Delivery received", "Waste / spoilage", "Count correction", "Staff meal", "Transfer out"] }, { k: "qty", l: `Quantity (${i.unit})`, t: "number", step: .01, req: true, hint: "Positive adds stock, negative removes it. Waste, staff meals and transfers are always deducted." }, { k: "note", l: "Note" }],
    vals: { reason: "Delivery received" }, saveLabel: "Apply adjustment",
    save(v) { let q = v.qty; if (["Waste / spoilage", "Staff meal", "Transfer out"].includes(v.reason)) q = -Math.abs(q); if (!q) return "Enter a quantity."; move(i, q, v.reason, v.note); K.commit("Stock adjustment", `${i.name} ${q > 0 ? "+" : ""}${q} ${i.unit} · ${v.reason}`); UI.toast(`${esc(i.name)}: ${i.stock} ${i.unit}`, "ok"); K.refresh(); } });
  const supplierEditor = s => K.editor({ title: s ? s.name : "Add supplier", wide: false,
    fields: [{ k: "name", l: "Company", req: true }, { k: "contact", l: "Contact person" }, { k: "phone", l: "Phone", t: "tel" }, { k: "email", l: "Email", t: "email" }, { k: "lead", l: "Lead time (days)", t: "number", min: 0, max: 60 }],
    vals: s || { lead: 2 },
    del: s ? { label: "Remove supplier", run: () => { db().suppliers = db().suppliers.filter(x => x !== s); db().inventory.forEach(i => { if (i.supplier === s.id) i.supplier = ""; }); K.commit("Removed supplier", s.name); K.refresh(); } } : null,
    save(v) { if (s) Object.assign(s, v); else db().suppliers.push({ id: U().uid("SP"), items: [], ...v }); K.commit(s ? "Updated supplier" : "Added supplier", v.name); K.refresh(); } });
  const poTotal = p => K.sum(p.lines, l => l.qty * l.cost);
  const autoPOs = () => {
    const low = db().inventory.filter(i => i.stock < i.par * .6 && !db().purchaseOrders.some(p => ["Draft", "Sent"].includes(p.status) && p.lines.some(l => l.item === i.id)));
    if (!low.length) { UI.toast("Nothing below 60% of par that isn't already on order", "ok"); return; }
    const by = {}; low.forEach(i => (by[i.supplier || "none"] = by[i.supplier || "none"] || []).push(i));
    const made = Object.entries(by).map(([s, L]) => { const p = { id: "PO-" + (1043 + db().purchaseOrders.length), supplier: s === "none" ? "" : s, created: K.today(), status: "Draft", lines: L.map(i => ({ item: i.id, qty: +Math.max(1, i.par * 1.2 - i.stock).toFixed(1), cost: i.cost })), by: K.me()?.name }; db().purchaseOrders.unshift(p); return p; });
    K.commit("Generated purchase orders", made.map(p => p.id).join(", ")); UI.toast(`${made.length} draft purchase order${made.length > 1 ? "s" : ""} created`, "ok"); K.st("inventory", {}).tab = "po"; K.refresh();
  };
  const poEditor = p => {
    const isNew = !p, cur = p ? JSON.parse(JSON.stringify(p)) : { supplier: db().suppliers[0]?.id || "", lines: [{ item: db().inventory[0].id, qty: 1, cost: db().inventory[0].cost }] };
    const m = UI.modal(`<form class="stack" style="gap:16px" novalidate><div><h2>${isNew ? "New purchase order" : p.id}</h2>${p ? `<p class="muted">${p.status} · created ${UI.date(p.created)} by ${esc(p.by || "")}</p>` : ""}</div>
      <div class="field"><label for="po-s">Supplier</label><select class="input" id="po-s">${db().suppliers.map(s => `<option value="${s.id}" ${cur.supplier === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit cost</th><th class="r">Line</th><th></th></tr></thead><tbody id="po-l"></tbody></table></div>
      <div class="row"><button type="button" class="btn btn-ghost btn-sm" id="po-add"><i class="bi bi-plus-lg"></i>Add line</button><span class="spacer"></span><b id="po-tot"></b></div>
      <div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
      <div class="row editor-foot">${p && p.status === "Draft" ? `<button type="button" class="btn btn-ghost danger" id="po-del"><i class="bi bi-trash"></i>Delete</button>` : ""}<span class="spacer"></span><button type="button" class="btn btn-ghost" data-c>Close</button>${!p || p.status === "Draft" ? `<button class="btn btn-primary"><i class="bi bi-check2"></i>Save draft</button>` : ""}</div></form>`, { wide: true });
    const f = m.el.querySelector("form"), editable = !p || p.status === "Draft";
    const draw = () => {
      f.querySelector("#po-l").innerHTML = cur.lines.map((l, k) => `<tr><td>${editable ? `<select class="status-sel" data-li="${k}">${db().inventory.map(i => `<option value="${i.id}" ${i.id === l.item ? "selected" : ""}>${esc(i.name)} (${i.unit})</option>`).join("")}</select>` : esc(inv(l.item)?.name || l.item)}</td>
        <td class="r">${editable ? `<input class="input sel-sm" style="width:90px" type="number" min="0" step=".1" value="${l.qty}" data-lq="${k}">` : l.qty}</td><td class="r">${editable ? `<input class="input sel-sm" style="width:100px" type="number" min="0" step=".01" value="${l.cost}" data-lc="${k}">` : money2(l.cost)}</td><td class="r">${money2(l.qty * l.cost)}</td><td class="r">${editable && cur.lines.length > 1 ? `<button type="button" class="icon-btn" data-lx="${k}" aria-label="Remove line"><i class="bi bi-x"></i></button>` : ""}</td></tr>`).join("");
      f.querySelector("#po-tot").textContent = "Total " + money2(poTotal(cur));
      f.querySelectorAll("[data-li]").forEach(s => s.onchange = () => { const l = cur.lines[+s.dataset.li]; l.item = s.value; l.cost = inv(s.value).cost; draw(); });
      f.querySelectorAll("[data-lq]").forEach(s => s.oninput = () => { cur.lines[+s.dataset.lq].qty = +s.value; f.querySelector("#po-tot").textContent = "Total " + money2(poTotal(cur)); });
      f.querySelectorAll("[data-lc]").forEach(s => s.oninput = () => { cur.lines[+s.dataset.lc].cost = +s.value; f.querySelector("#po-tot").textContent = "Total " + money2(poTotal(cur)); });
      f.querySelectorAll("[data-lx]").forEach(b => b.onclick = () => { cur.lines.splice(+b.dataset.lx, 1); draw(); });
    };
    f.querySelector("#po-add").style.display = editable ? "" : "none";
    f.querySelector("#po-s").disabled = !editable;
    f.querySelector("#po-add").onclick = () => { const i = db().inventory[0]; cur.lines.push({ item: i.id, qty: 1, cost: i.cost }); draw(); };
    f.querySelector("[data-c]").onclick = m.close;
    f.querySelector("#po-del")?.addEventListener("click", () => { db().purchaseOrders = db().purchaseOrders.filter(x => x !== p); K.commit("Deleted purchase order", p.id); m.close(); K.refresh(); });
    f.onsubmit = e => { e.preventDefault(); cur.supplier = f.querySelector("#po-s").value; if (!cur.lines.some(l => l.qty > 0)) { f.querySelector("[data-err]").textContent = "Add at least one line with a quantity."; return; }
      cur.lines = cur.lines.filter(l => l.qty > 0);
      if (isNew) { const np = { id: "PO-" + (1043 + db().purchaseOrders.length), created: K.today(), status: "Draft", by: K.me()?.name, ...cur }; db().purchaseOrders.unshift(np); K.commit("Created purchase order", np.id); } else { Object.assign(p, cur); K.commit("Updated purchase order", p.id); }
      m.close(); K.refresh(); };
    draw();
  };
  D.inventory = () => {
    const st = K.st("inventory", { tab: "stock", q: "" }), L = D.lowStock(Models.forecast()), attn = L.filter(i => i.level !== "OK").length;
    const open = db().purchaseOrders.filter(p => ["Draft", "Sent"].includes(p.status));
    const head = `<div class="stats"><div class="stat"><span class="k"><i class="bi bi-box-seam"></i>Stock items</span><span class="v">${L.length}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-exclamation-triangle" style="color:var(--error)"></i>Need attention</span><span class="v">${attn}</span><span class="d subtle">${L.filter(i => i.level === "Critical").length} critical for tomorrow</span></div>
      <div class="stat"><span class="k"><i class="bi bi-cash-coin"></i>Stock value</span><span class="v">${money(Math.round(K.sum(db().inventory, i => i.stock * (i.cost || 0))))}</span></div>
      <div class="stat"><span class="k"><i class="bi bi-truck"></i>Open purchase orders</span><span class="v">${open.length}</span><span class="d subtle">${money2(K.sum(open, poTotal))}</span></div></div>`;
    const tabs = K.tabs("inventory", [["stock", "bi-box-seam", "Stock", attn], ["po", "bi-truck", "Purchase orders", open.length], ["suppliers", "bi-building", "Suppliers"], ["moves", "bi-arrow-left-right", "Movements"]], st.tab);
    if (st.tab === "suppliers") return head + `<div class="box"><div class="box-h">${tabs}<button class="btn btn-primary btn-sm" id="sp-new"><i class="bi bi-plus-lg"></i>Add supplier</button></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Supplier</th><th>Contact</th><th>Phone / email</th><th class="r">Lead time</th><th>Supplies</th><th></th></tr></thead><tbody>
      ${db().suppliers.map(s => `<tr><td><b style="font-weight:600">${esc(s.name)}</b></td><td>${esc(s.contact || "")}</td><td class="subtle">${esc(s.phone || "")}<div>${esc(s.email || "")}</div></td><td class="r">${s.lead ?? "—"} d</td><td class="subtle">${db().inventory.filter(i => i.supplier === s.id).map(i => esc(i.name)).join(", ") || "—"}</td><td class="r"><button class="icon-btn" data-sp="${s.id}" aria-label="Edit ${esc(s.name)}"><i class="bi bi-pencil-square"></i></button></td></tr>`).join("") || K.emptyRow(6, "No suppliers yet.")}</tbody></table></div></div>`;
    if (st.tab === "po") return head + `<div class="box"><div class="box-h">${tabs}<div class="row"><button class="btn btn-ghost btn-sm" id="po-auto"><i class="bi bi-magic"></i>Draft from low stock</button><button class="btn btn-primary btn-sm" id="po-new"><i class="bi bi-plus-lg"></i>New PO</button></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>PO</th><th>Supplier</th><th>Lines</th><th class="r">Total</th><th>Created</th><th>Status</th><th class="r">Actions</th></tr></thead><tbody>
      ${db().purchaseOrders.map(p => `<tr><td><b>${p.id}</b></td><td>${esc(sup(p.supplier)?.name || "—")}</td><td class="subtle" style="max-width:260px">${p.lines.map(l => `${l.qty} ${inv(l.item)?.unit || ""} ${esc(inv(l.item)?.name || l.item)}`).join(", ")}</td><td class="r">${money2(poTotal(p))}</td><td class="subtle">${UI.date(p.created, { month: "short", day: "numeric" })}</td>
        <td><span class="badge ${({ Draft: "b-gray", Sent: "b-blue", Received: "b-ok", Cancelled: "b-bad" })[p.status]}">${p.status}</span></td><td class="r"><div class="row" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap">${p.status === "Draft" ? `<button class="btn btn-ghost btn-sm" data-send="${p.id}"><i class="bi bi-send"></i>Send</button>` : ""}${p.status === "Sent" ? `<button class="btn btn-primary btn-sm" data-recv="${p.id}"><i class="bi bi-box-arrow-in-down"></i>Receive</button><button class="icon-btn" data-pcx="${p.id}" aria-label="Cancel PO"><i class="bi bi-x-circle"></i></button>` : ""}<button class="icon-btn" data-po="${p.id}" aria-label="Open ${p.id}"><i class="bi bi-eye"></i></button></div></td></tr>`).join("") || K.emptyRow(7, "No purchase orders yet.")}</tbody></table></div></div>`;
    if (st.tab === "moves") return head + `<div class="box"><div class="box-h">${tabs}<button class="btn btn-ghost btn-sm" id="mv-csv"><i class="bi bi-download"></i>Export</button></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Item</th><th class="r">Change</th><th>Reason</th><th>Note</th><th>By</th></tr></thead><tbody>
      ${db().stockMoves.slice(0, 120).map(m => `<tr><td class="subtle">${K.dt(m.at)}</td><td>${esc(inv(m.item)?.name || m.item)}</td><td class="r" style="color:${m.qty >= 0 ? "var(--success)" : "var(--error)"};font-weight:600">${m.qty > 0 ? "+" : ""}${m.qty} ${inv(m.item)?.unit || ""}</td><td>${esc(m.reason)}</td><td class="subtle">${esc(m.note || "")}</td><td class="subtle">${esc(m.by)}</td></tr>`).join("") || K.emptyRow(6, "Stock movements appear here when you adjust stock or receive deliveries.")}</tbody></table></div></div>`;
    const q = st.q.toLowerCase(), S = L.filter(i => !q || i.name.toLowerCase().includes(q)).sort((a, b) => a.ratio - b.ratio);
    return head + `<div class="box"><div class="box-h">${tabs}<div class="row">${K.search("iv-q", "Search stock", st.q)}<button class="btn btn-ghost btn-sm" id="iv-csv"><i class="bi bi-download"></i>Export</button><button class="btn btn-primary btn-sm" id="iv-new"><i class="bi bi-plus-lg"></i>Add item</button></div></div>
      <div class="note" style="margin-bottom:12px"><i class="bi bi-info-circle"></i><span>Alerts combine stock on hand with tomorrow's food demand forecast. <b style="color:var(--error)">Critical</b> means stock won't cover tomorrow's expected demand.</span></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Item</th><th class="r">In stock</th><th class="r">Par</th><th class="r">Needed tomorrow</th><th>Level</th><th>Supplier</th><th class="r">Actions</th></tr></thead><tbody>
      ${S.map(i => { const col = i.level === "Critical" ? D.C.bad : i.level === "Low" ? D.C.gold : D.C.ok; return `<tr><td><b style="font-weight:600;${i.level === "Critical" ? "color:var(--error)" : ""}">${esc(i.name)}</b><div class="subtle">${i.dishes.map(d => esc(Store.dish(d)?.name || d)).join(", ") || "Not linked to dishes"}</div></td>
        <td class="r" style="${i.level !== "OK" ? "color:var(--error);font-weight:600" : ""}">${i.stock} ${i.unit}</td><td class="r subtle">${i.par}</td><td class="r">${i.tomorrow}</td>
        <td style="min-width:130px"><div class="row" style="gap:8px;flex-wrap:nowrap"><span class="stock"><span style="width:${Math.min(100, i.ratio * 100)}%;background:${col}"></span></span><span class="badge ${i.level === "Critical" ? "b-bad" : i.level === "Low" ? "b-warn" : "b-ok"}">${i.level}</span></div></td>
        <td class="subtle">${esc(sup(i.supplier)?.name || "—")}</td><td class="r"><div class="row" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap"><button class="btn btn-ghost btn-sm" data-adj="${i.id}"><i class="bi bi-plus-slash-minus"></i>Adjust</button><button class="icon-btn" data-iv="${i.id}" aria-label="Edit ${esc(i.name)}"><i class="bi bi-pencil-square"></i></button></div></td></tr>`; }).join("") || K.emptyRow(7, "No stock items match.")}</tbody></table></div></div>`;
  };
  D.mount_inventory = root => {
    const st = K.st("inventory", {}); K.bindTabs(root, "inventory");
    const $ = s => root.querySelector(s);
    $("#iv-q")?.addEventListener("input", e => { st.q = e.target.value; const p = e.target.selectionStart; K.refresh(); const i = document.querySelector("#iv-q"); i?.focus(); i?.setSelectionRange(p, p); });
    $("#iv-new")?.addEventListener("click", () => itemEditor(null));
    $("#iv-csv")?.addEventListener("click", () => K.csv(`stock-${K.today()}.csv`, [["Item", "Unit", "In stock", "Par", "Cost per unit", "Stock value", "Supplier"], ...db().inventory.map(i => [i.name, i.unit, i.stock, i.par, i.cost, (i.stock * i.cost).toFixed(2), sup(i.supplier)?.name || ""])]));
    root.querySelectorAll("[data-iv]").forEach(b => b.onclick = () => itemEditor(inv(b.dataset.iv)));
    root.querySelectorAll("[data-adj]").forEach(b => b.onclick = () => adjust(inv(b.dataset.adj)));
    $("#sp-new")?.addEventListener("click", () => supplierEditor(null));
    root.querySelectorAll("[data-sp]").forEach(b => b.onclick = () => supplierEditor(sup(b.dataset.sp)));
    $("#po-new")?.addEventListener("click", () => poEditor(null));
    $("#po-auto")?.addEventListener("click", autoPOs);
    const po = id => db().purchaseOrders.find(p => p.id === id);
    root.querySelectorAll("[data-po]").forEach(b => b.onclick = () => poEditor(po(b.dataset.po)));
    root.querySelectorAll("[data-send]").forEach(b => b.onclick = () => { const p = po(b.dataset.send); p.status = "Sent"; p.sent = K.today(); K.commit("Sent purchase order", `${p.id} → ${sup(p.supplier)?.name || ""}`); UI.toast(`${p.id} sent to ${esc(sup(p.supplier)?.name || "supplier")}`, "ok"); K.refresh(); });
    root.querySelectorAll("[data-pcx]").forEach(b => b.onclick = () => { const p = po(b.dataset.pcx); K.confirm(`Cancel ${p.id}?`, "The supplier should be told separately.", () => { p.status = "Cancelled"; K.commit("Cancelled purchase order", p.id); K.refresh(); }, { label: "Cancel PO" }); });
    root.querySelectorAll("[data-recv]").forEach(b => b.onclick = () => { const p = po(b.dataset.recv); p.lines.forEach(l => { const i = inv(l.item); if (i) { move(i, l.qty, "Delivery received", p.id); i.cost = l.cost; } }); p.status = "Received"; p.received = K.today(); K.commit("Received purchase order", p.id); UI.toast(`${p.id} received. Stock updated.`, "ok"); K.refresh(); });
    $("#mv-csv")?.addEventListener("click", () => K.csv("stock-movements.csv", [["When", "Item", "Change", "Reason", "Note", "By"], ...db().stockMoves.map(m => [m.at, inv(m.item)?.name || m.item, m.qty, m.reason, m.note, m.by])]));
  };

  // ============================================================ PRICING
  D.pricing = () => {
    const ai = db().settings.ai, st = K.st("pricing", { date: K.today() });
    return `<div class="note gold"><i class="bi bi-stars"></i><span>The pricing model (POST /predict-price) uses date, room type and occupancy, kept between <b>−${ai.floor}%</b> and <b>+${ai.ceiling}%</b> of each base rate${Store.can("ai") ? ' (<a href="#/admin/ai">change guardrails</a>)' : ""}. Apply a suggestion, or type your own rate. The live rate is what guests pay.</span></div>
    <div class="box"><div class="box-h"><h3>Room rates</h3><div class="row"><label for="pr-date" class="subtle">Suggest for</label><input type="date" class="input sel-sm" id="pr-date" value="${st.date}"><button class="btn btn-ghost btn-sm" id="pr-reset"><i class="bi bi-arrow-counterclockwise"></i>Reset all to base</button><button class="btn btn-primary btn-sm" id="pr-all"><i class="bi bi-check2-all"></i>Apply all suggestions</button></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Room</th><th class="r">Live rate</th><th class="r">AI suggested</th><th>Why</th><th>Set rate</th><th class="r"></th></tr></thead><tbody id="pr-rows"></tbody></table></div></div>
    <div class="box"><div class="box-h"><h3>14-day outlook <span class="badge b-ai"><i class="bi bi-stars"></i>Suggested nightly rates</span></h3><span class="subtle">Use this to plan promotions and minimum stays</span></div><div class="tbl-wrap" id="pr-cal"></div></div>`;
  };
  D.mount_pricing = root => {
    const st = K.st("pricing", {}), R = () => cat().rooms.filter(r => r.active !== false);
    const set = (r, p, how) => { const was = Store.roomPrice(r); if (p === r.base) delete db().priceOverrides[r.id]; else db().priceOverrides[r.id] = p; K.commit("Changed room rate", `${r.name} ${money(was)} → ${money(p)} (${how})`); };
    const draw = () => {
      root.querySelector("#pr-rows").innerHTML = R().map(r => { const cur = Store.roomPrice(r), p = Models.price({ room_type: r.id, date: st.date }), d = (p.suggested_price - cur) / cur * 100, same = p.suggested_price === cur;
        return `<tr><td><div class="row" style="gap:10px;flex-wrap:nowrap"><img src="${esc(r.img)}" alt="" class="thumb"><div><b style="font-weight:600">${esc(r.name)}</b><div class="subtle">${r.type}</div></div></div></td><td class="r"><b>${money(cur)}</b><div class="subtle" style="white-space:nowrap">base ${money(r.base)}${cur !== r.base ? ` · ${cur > r.base ? "+" : ""}${Math.round((cur - r.base) / r.base * 100)}%` : ""}</div></td>
          <td class="r"><b style="color:#8A6508">${money(p.suggested_price)}</b><div class="delta ${d >= 0 ? "up" : "down"}" style="font-size:.75rem">${same ? "matches" : (d >= 0 ? "+" : "") + d.toFixed(1) + "%"}</div></td><td class="subtle" style="font-size:.76rem;min-width:170px;max-width:260px">${p.factors.map(f => `${esc(f.factor)}${f.effect ? ` ${f.effect >= 0 ? "+" : ""}${f.effect}%` : ""}`).join(" · ")}</td>
          <td><div class="row" style="gap:6px;flex-wrap:nowrap"><div class="input-icon" style="width:96px"><i class="bi bi-currency-dollar"></i><input class="input sel-sm" type="number" min="1" value="${cur}" data-man="${r.id}" aria-label="Manual rate for ${esc(r.name)}"></div><button class="btn btn-ghost btn-sm" data-set="${r.id}">Set</button></div></td>
          <td class="r"><div class="row" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap"><button class="btn ${same ? "btn-ghost" : "btn-primary"} btn-sm" data-apply="${r.id}" data-p="${p.suggested_price}" ${same ? "disabled" : ""}><i class="bi bi-check2"></i>${same ? "Applied" : "Apply"}</button>${cur !== r.base ? `<button class="icon-btn" data-base="${r.id}" title="Reset to base" aria-label="Reset ${esc(r.name)} to base"><i class="bi bi-arrow-counterclockwise"></i></button>` : ""}</div></td></tr>`; }).join("");
      root.querySelectorAll("[data-apply]").forEach(b => b.onclick = () => { const r = Store.room(b.dataset.apply); set(r, +b.dataset.p, "AI suggestion"); UI.toast(`${esc(r.name)} now ${money(+b.dataset.p)} / night on the guest site`, "ok"); draw(); });
      root.querySelectorAll("[data-set]").forEach(b => b.onclick = () => { const r = Store.room(b.dataset.set), v = +root.querySelector(`[data-man="${r.id}"]`).value; if (!(v > 0)) { UI.toast("Enter a rate above zero", "bad"); return; } set(r, Math.round(v), "manual"); UI.toast(`${esc(r.name)} set to ${money(Math.round(v))}`, "ok"); draw(); });
      root.querySelectorAll("[data-base]").forEach(b => b.onclick = () => { const r = Store.room(b.dataset.base); set(r, r.base, "reset"); UI.toast(`${esc(r.name)} back to base ${money(r.base)}`, "ok"); draw(); });
      const days = Array.from({ length: 14 }, (_, i) => U().iso(U().addDays(U().today(), i)));
      root.querySelector("#pr-cal").innerHTML = `<table class="tbl cal"><thead><tr><th>Room</th>${days.map(d => { const x = U().parse(d), wk = x.getDay() === 5 || x.getDay() === 6; return `<th class="r ${wk ? "wk" : ""}">${x.toLocaleDateString("en-US", { weekday: "short" })}<div style="font-weight:500">${x.getDate()}</div></th>`; }).join("")}</tr></thead><tbody>${R().map(r => `<tr><td style="white-space:nowrap"><b style="font-weight:600">${esc(r.name)}</b></td>${days.map(d => { const p = Models.price({ room_type: r.id, date: d }).suggested_price, k = (p - r.base) / r.base; return `<td class="r num" style="background:${k > .08 ? "rgba(212,160,23,.16)" : k < -.06 ? "rgba(91,122,158,.12)" : "transparent"}">${p}</td>`; }).join("")}</tr>`).join("")}</tbody></table>`;
    };
    root.querySelector("#pr-date").onchange = e => { st.date = e.target.value || K.today(); draw(); };
    root.querySelector("#pr-all").onclick = () => { let n = 0; R().forEach(r => { const p = Models.price({ room_type: r.id, date: st.date }).suggested_price; if (p !== Store.roomPrice(r)) { set(r, p, "AI suggestion"); n++; } }); Store.save(); UI.toast(n ? `${n} rates updated` : "All rates already match", "ok"); draw(); };
    root.querySelector("#pr-reset").onclick = () => K.confirm("Reset every room to its base rate?", "Guests will see base rates straight away.", () => { db().priceOverrides = {}; K.commit("Reset all rates", "Base rates restored"); UI.toast("All rooms back to base rates", "ok"); draw(); }, { label: "Reset rates", danger: false });
    if (db().settings.ai.autoApply) { let n = 0; R().forEach(r => { const p = Models.price({ room_type: r.id }).suggested_price; if (p !== Store.roomPrice(r)) { db().priceOverrides[r.id] = p; n++; } }); if (n) { K.commit("Auto-applied rates", `${n} rooms`); UI.toast(`Auto-pricing updated ${n} rates`, "ok"); } }
    draw();
  };
})();
