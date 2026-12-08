/* Stay&Dine — restaurant: menu, AI picks, cart & checkout (Dine-in / Room Service / Takeaway), table reservation */
(function () {
  const { DISHES, HOTEL } = window.SD_DATA;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const M = window.Menu = {};

  M.dishCard = d => {
    const fav = Store.favorites().includes(d.id), inCart = Store.db.cart.find(x => x.id === d.id);
    return `<article class="dish" data-dish="${d.id}">
      <div class="ph"><img src="${d.img}" alt="${esc(d.name)}" loading="lazy">
        <button class="icon-btn fav ${fav ? "on" : ""}" data-fav="${d.id}" aria-label="${fav ? "Remove from" : "Save to"} favourites" aria-pressed="${fav}"><i class="bi ${fav ? "bi-heart-fill" : "bi-heart"}"></i></button>
        <div class="badges">${d.soldOut ? `<span class="badge b-gray"><i class="bi bi-slash-circle"></i>Sold out today</span>` : ""}${d.veg ? `<span class="badge b-ok"><i class="bi bi-leaf"></i>Veg</span>` : ""}${d.spicy ? `<span class="badge b-bad"><i class="bi bi-fire"></i>Spicy</span>` : ""}${d.popular ? `<span class="badge b-ai"><i class="bi bi-trophy"></i>Popular</span>` : ""}</div></div>
      <div class="bd"><div class="top"><h3 style="font-size:1.02rem">${esc(d.name)}</h3><span class="price num">${money(d.price)}</span></div>
        <p class="desc">${esc(d.desc)}</p>
        <div class="foot"><span class="rating"><i class="bi bi-star-fill"></i>${d.rating}<span class="subtle" style="font-weight:400;margin-left:6px">${d.prep} min</span></span>
          ${d.soldOut ? `<button class="btn btn-ghost btn-sm" disabled><i class="bi bi-slash-circle"></i>Sold out</button>` : inCart ? `<div class="qty" aria-label="Quantity"><button data-dec="${d.id}" aria-label="Decrease"><i class="bi bi-dash"></i></button><span>${inCart.qty}</span><button data-inc="${d.id}" aria-label="Increase"><i class="bi bi-plus"></i></button></div>`
            : `<button class="btn btn-primary btn-sm" data-addc="${d.id}"><i class="bi bi-cart-plus"></i>Add</button>`}</div></div></article>`;
  };
  M.bindDishes = (root, rerender) => {
    const re = rerender || (() => window.App.route());
    root.querySelectorAll("[data-fav]").forEach(b => b.onclick = e => { e.stopPropagation(); const on = Store.toggleFav(b.dataset.fav); UI.toast(on ? "Saved to favourites" : "Removed from favourites"); re(); });
    root.querySelectorAll("[data-addc]").forEach(b => b.onclick = () => { Store.addToCart(b.dataset.addc); UI.renderNav(); UI.toast(`${esc(Store.dish(b.dataset.addc).name)} added`, "ok"); re(); });
    root.querySelectorAll("[data-inc]").forEach(b => b.onclick = () => { const l = Store.db.cart.find(x => x.id === b.dataset.inc); Store.setQty(b.dataset.inc, l.qty + 1); UI.renderNav(); re(); });
    root.querySelectorAll("[data-dec]").forEach(b => b.onclick = () => { const l = Store.db.cart.find(x => x.id === b.dataset.dec); Store.setQty(b.dataset.dec, l.qty - 1); UI.renderNav(); re(); });
  };

  // ======================= MENU =======================
  M.restaurant = () => {
    const st = M._state || (M._state = { cat: "All", veg: false, spicy: false, cheap: false, q: "" });
    return { title: "Restaurant · Stay&Dine", html: `
      <section class="resto-hero"><img src="assets/img/resto.jpg" alt="Stay&Dine Kitchen dining room"><div class="wrap">
        <div><span class="eyebrow" style="color:var(--gold)">Stay&amp;Dine Kitchen</span><h1 style="margin-top:8px">Our restaurant</h1>
          <p>Seasonal plates from our open kitchen. Dine in, take away, or order to your room and add it to your bill.</p>
          <div class="hours"><span><i class="bi bi-clock"></i>${HOTEL.restaurant}</span><span><i class="bi bi-door-open"></i>Room service ${HOTEL.roomService}</span></div></div>
        <div class="search-dish input-icon"><i class="bi bi-search"></i><input class="input" id="m-q" type="search" placeholder="Search dishes…" value="${esc(st.q)}" aria-label="Search dishes"></div>
      </div></section>
      <div class="menu-tools"><div class="wrap">
        <div class="seg" id="m-cats">${["All", ...Store.db.catalog.categories].map(c => `<button class="${st.cat === c ? "on" : ""}" data-c="${c}">${c}</button>`).join("")}</div>
        <div class="row" style="gap:8px"><span class="subtle">Filters</span>
          <button class="chip ${st.veg ? "on" : ""}" data-f="veg"><i class="bi bi-leaf"></i>Veg</button><button class="chip ${st.spicy ? "on" : ""}" data-f="spicy"><i class="bi bi-fire"></i>Spicy</button><button class="chip ${st.cheap ? "on" : ""}" data-f="cheap">Under $10</button></div>
      </div></div>
      <section class="section-sm"><div class="wrap stack" style="gap:40px">
        <div class="picks"><div class="section-head" style="margin-bottom:18px"><div><div class="ai-head"><span class="ai-spark" style="background:var(--white)"><i class="bi bi-stars"></i></span><h2 style="font-size:1.35rem">AI picks for you</h2></div>
          <p class="muted" id="m-pickwhy">Based on ${Store.user() ? "your past orders, " : ""}the time of day and dietary preferences.</p></div></div>
          <div class="rail" id="m-picks">${Array.from({ length: 4 }, () => `<div class="rec-card" style="min-height:280px;background:rgba(255,255,255,.6);border:0"></div>`).join("")}</div></div>
        <div><div class="row" style="justify-content:space-between;margin-bottom:18px"><h2 id="m-title">Full menu</h2><span class="subtle" id="m-count"></span></div>
          <div class="dish-grid" id="m-grid"></div></div>
      </div></section>
      <div class="menu-bar"><a class="btn btn-gold" href="#/cart" id="m-cartbtn"><i class="bi bi-cart3"></i>View cart (${Store.cartCount()})</a><a class="btn btn-ghost" href="#/reserve"><i class="bi bi-calendar-event"></i>Reserve a table</a></div>`,
      mount(root) {
        const grid = root.querySelector("#m-grid");
        const render = () => {
          const q = st.q.toLowerCase();
          const L = DISHES.filter(d => (st.cat === "All" || d.cat === st.cat) && (!st.veg || d.veg) && (!st.spicy || d.spicy) && (!st.cheap || d.price < 10) && (!q || (d.name + " " + d.desc).toLowerCase().includes(q)));
          root.querySelector("#m-title").textContent = st.cat === "All" ? "Full menu" : st.cat;
          root.querySelector("#m-count").textContent = `${L.length} dish${L.length === 1 ? "" : "es"}`;
          grid.innerHTML = L.map(M.dishCard).join("") || `<div class="empty" style="grid-column:1/-1"><span class="ico"><i class="bi bi-search"></i></span><b>No dishes match</b><span>Try another search or clear a filter.</span></div>`;
          M.bindDishes(grid, render);
          root.querySelector("#m-cartbtn").innerHTML = `<i class="bi bi-cart3"></i>View cart (${Store.cartCount()})`;
        };
        root.querySelectorAll("#m-cats button").forEach(b => b.onclick = () => { st.cat = b.dataset.c; root.querySelectorAll("#m-cats button").forEach(x => x.classList.toggle("on", x === b)); render(); });
        root.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { st[b.dataset.f] = !st[b.dataset.f]; b.classList.toggle("on", st[b.dataset.f]); render(); });
        root.querySelector("#m-q").oninput = e => { st.q = e.target.value; render(); };
        render();
        API.recommend(Store.user()?.id).then(r => {
          const el = root.querySelector("#m-picks"); if (!el) return;
          el.innerHTML = r.dishes.slice(0, 4).map(window.Pages.recCard).join("");
          el.querySelectorAll("[data-add]").forEach(b => b.onclick = e => { e.stopPropagation(); Store.addToCart(b.dataset.add); UI.renderNav(); UI.toast(`${esc(Store.dish(b.dataset.add).name)} added`, "ok"); render(); });
        });
      } };
  };

  // ======================= CART & CHECKOUT =======================
  M.cart = () => {
    const items = Store.cartItems(), u = Store.user(), stay = u ? Store.activeStay(u.id) : null;
    const ck = Store.db.checkout || (Store.db.checkout = { mode: stay ? "Room Service" : "Dine-in", roomNo: "", table: "", chargeToRoom: true, notes: "" });
    if (stay && !ck.roomNo) ck.roomNo = stay.roomNo;
    if ((ck.mode === "Room Service" && !Config.feature("roomService")) || (ck.mode === "Takeaway" && !Config.feature("takeaway"))) ck.mode = "Dine-in";
    if (!items.length) return { title: "Cart · Stay&Dine", html: `<header class="page-head"><div class="wrap"><div><h1>Your cart</h1></div></div></header>
      <section class="section"><div class="wrap empty"><span class="ico"><i class="bi bi-cart3"></i></span><h2>Your cart is empty</h2><p class="muted">Add dishes from the menu, or ask the AI assistant what to try.</p><div class="row"><a class="btn btn-primary" href="#/restaurant"><i class="bi bi-cup-hot"></i>Browse the menu</a><a class="btn btn-ghost" href="#/assistant"><i class="bi bi-robot"></i>Ask the assistant</a></div></div></section>` };
    return { title: "Cart · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/restaurant">Restaurant</a><i class="bi bi-chevron-right"></i>Cart</div><h1>Your cart</h1>
        <p>${u ? "Choose how you'd like your order, then place it." : "You can review your cart now. We'll ask you to log in when you place the order."}</p></div></div></header>
      <section class="section-sm"><div class="wrap split">
        <div class="stack" style="gap:20px">
          <div class="panel"><h2 style="margin-bottom:16px">Items</h2><div id="c-lines">${items.map(x => `<div class="cart-line"><img src="${x.dish.img}" alt=""><div style="min-width:0"><b>${esc(x.dish.name)}</b><div class="subtle">${money(x.dish.price)} each</div></div>
            <div class="qty"><button data-dec="${x.id}" aria-label="Decrease"><i class="bi bi-dash"></i></button><span>${x.qty}</span><button data-inc="${x.id}" aria-label="Increase"><i class="bi bi-plus"></i></button></div>
            <div class="row right" style="gap:4px;flex-wrap:nowrap"><span class="lt num">${money2(x.dish.price * x.qty)}</span><button class="icon-btn" data-rm="${x.id}" aria-label="Remove ${esc(x.dish.name)}"><i class="bi bi-trash"></i></button></div></div>`).join("")}</div></div>
          <div class="panel stack" style="gap:16px"><h2>How would you like it?</h2>
            <div class="choices" id="c-mode">${[["Dine-in", "bi-shop", "Served at your table"], ["Room Service", "bi-door-open", "Delivered to your room"], ["Takeaway", "bi-bag", "Ready to collect"]].filter(([m]) => m === "Dine-in" || Config.feature(m === "Takeaway" ? "takeaway" : "roomService")).map(([m, i, s]) => `<div class="choice ${ck.mode === m ? "on" : ""}" data-m="${m}" tabindex="0" role="radio" aria-checked="${ck.mode === m}"><i class="bi ${i}"></i><div><b>${m}</b><span>${s}</span></div></div>`).join("")}</div>
            <div id="c-modebox"></div>
            <div class="field"><label for="c-notes">Kitchen notes <span class="subtle" style="font-weight:400">(optional)</span></label><input class="input" id="c-notes" placeholder="Allergies, no onions, extra sauce…" value="${esc(ck.notes)}"></div>
          </div>
        </div>
        <aside class="panel panel-tight stack" style="position:sticky;top:calc(var(--nav-h) + 24px)">
          <h2>Order summary</h2><div class="sum" id="c-sum"></div><div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
          <button class="btn btn-primary btn-lg btn-block" id="c-place"><i class="bi bi-bag-check"></i>Place order</button>
          <a class="btn btn-ghost btn-block" href="#/restaurant"><i class="bi bi-arrow-left"></i>Continue shopping</a></aside>
      </div></section>`,
      mount(root) {
        const rer = () => window.App.route();
        root.querySelectorAll("[data-inc]").forEach(b => b.onclick = () => { const l = Store.db.cart.find(x => x.id === b.dataset.inc); Store.setQty(b.dataset.inc, l.qty + 1); UI.renderNav(); rer(); });
        root.querySelectorAll("[data-dec]").forEach(b => b.onclick = () => { const l = Store.db.cart.find(x => x.id === b.dataset.dec); Store.setQty(b.dataset.dec, l.qty - 1); UI.renderNav(); rer(); });
        root.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { Store.setQty(b.dataset.rm, 0); UI.renderNav(); UI.toast("Removed from cart"); rer(); });
        const modeBox = root.querySelector("#c-modebox"), err = root.querySelector("[data-err]");
        const drawMode = () => {
          const u2 = Store.user(), stay2 = u2 ? Store.activeStay(u2.id) : null;
          if (ck.mode === "Room Service") modeBox.innerHTML = stay2 ? `<div class="note ok"><i class="bi bi-check-circle"></i><span>Delivering to <b>Room ${stay2.roomNo}</b> (${esc(Store.room(stay2.roomId).name)}). About 25–35 minutes.</span></div>
              <label class="choice ${ck.chargeToRoom ? "on" : ""}" id="c-ctr" style="align-items:center"><i class="bi bi-door-open"></i><div style="flex:1"><b>Order to Room: charge to my room bill</b><span>Added to your combined bill, paid at checkout</span></div><input type="checkbox" ${ck.chargeToRoom ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--blue)"></label>`
            : `<div class="field"><label for="c-room">Room number</label><input class="input" id="c-room" inputmode="numeric" placeholder="e.g. 712" value="${esc(ck.roomNo)}"></div><div class="note"><i class="bi bi-info-circle"></i><span>${u2 ? "We couldn't find an active stay on your account. Enter your room number and the front desk will verify it." : "Log in when you place the order and we'll find your room automatically."}</span></div>`;
          else if (ck.mode === "Dine-in") modeBox.innerHTML = `<div class="form-grid"><div class="field"><label for="c-table">Table number <span class="subtle" style="font-weight:400">(optional)</span></label><input class="input" id="c-table" placeholder="e.g. T12" value="${esc(ck.table)}"></div>
              <div class="field"><label>&nbsp;</label><a class="btn btn-ghost" href="#/reserve"><i class="bi bi-calendar-event"></i>No table yet? Reserve one</a></div></div>${stay2 ? `<label class="choice ${ck.chargeToRoom ? "on" : ""}" id="c-ctr" style="align-items:center"><i class="bi bi-door-open"></i><div style="flex:1"><b>Charge to Room ${stay2.roomNo}</b><span>Add this meal to your combined bill</span></div><input type="checkbox" ${ck.chargeToRoom ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--blue)"></label>` : ""}`;
          else modeBox.innerHTML = `<div class="note"><i class="bi bi-clock"></i><span>Ready to collect from the restaurant counter in about 20 minutes.</span></div>`;
          const ctr = modeBox.querySelector("#c-ctr"); if (ctr) ctr.querySelector("input").onchange = e => { ck.chargeToRoom = e.target.checked; ctr.classList.toggle("on", ck.chargeToRoom); Store.save(); sum(); };
          const rn = modeBox.querySelector("#c-room"); if (rn) rn.oninput = e => { ck.roomNo = e.target.value.replace(/\D/g, ""); e.target.value = ck.roomNo; Store.save(); };
          const tb = modeBox.querySelector("#c-table"); if (tb) tb.oninput = e => { ck.table = e.target.value; Store.save(); };
          sum();
        };
        const sum = () => {
          const sub = Store.cartSubtotal(), svc = sub * HOTEL.serviceRate, tax = (sub + svc) * HOTEL.taxRate;
          root.querySelector("#c-sum").innerHTML = `<div><span class="muted">Subtotal (${Store.cartCount()} items)</span><span class="num">${money2(sub)}</span></div><div><span class="muted">Service (${Math.round(HOTEL.serviceRate * 100)}%)</span><span class="num">${money2(svc)}</span></div><div><span class="muted">Taxes (${Math.round(HOTEL.taxRate * 100)}%)</span><span class="num">${money2(tax)}</span></div>
            <div class="total"><span>Total</span><span class="num">${money2(sub + svc + tax)}</span></div>${ck.mode !== "Takeaway" && ck.chargeToRoom && Store.user() && Store.activeStay(Store.user().id) ? `<span class="badge b-blue" style="justify-self:start"><i class="bi bi-door-open"></i>Goes on your room bill</span>` : ""}`;
        };
        root.querySelectorAll("#c-mode .choice").forEach(c => { const pickM = () => { ck.mode = c.dataset.m; Store.save(); root.querySelectorAll("#c-mode .choice").forEach(x => { x.classList.toggle("on", x === c); x.setAttribute("aria-checked", x === c); }); err.textContent = ""; drawMode(); }; c.onclick = pickM; c.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickM(); } }; });
        root.querySelector("#c-notes").oninput = e => { ck.notes = e.target.value; Store.save(); };
        drawMode();
        root.querySelector("#c-place").onclick = () => {
          err.textContent = "";
          UI.requireAuth(ck.mode === "Room Service" ? "Log in to order to your room" : "Log in to place your order", async user => {
            const stay3 = Store.activeStay(user.id);
            if (ck.mode === "Room Service" && !stay3 && !ck.roomNo) { drawMode(); err.textContent = "Enter your room number for room service."; return; }
            let o;
            try {
              o = await Store.placeOrder({ userId: user.id, guestName: user.name, items: Store.db.cart.map(x => ({ ...x })), mode: ck.mode,
                roomNo: ck.mode === "Room Service" ? (stay3?.roomNo || ck.roomNo) : "", table: ck.mode === "Dine-in" ? ck.table : "",
                chargeToRoom: ck.mode !== "Takeaway" && !!stay3 && ck.chargeToRoom, notes: ck.notes });
            } catch (ex) { err.textContent = ex.message; return; }   // e.g. an item just sold out
            Store.db.checkout = null; Store.save(); UI.renderNav(); UI.go("/ordered/" + o.id);
          });
        };
      } };
  };

  M.ordered = ({ id }) => {
    const o = Store.db.orders.find(x => x.id === id), u = Store.user(); if (!o || !u || o.userId !== u.id) return window.Pages.notFound();
    const sub = Store.orderTotal(o), eta = o.mode === "Room Service" ? "25–35 minutes" : o.mode === "Takeaway" ? "about 20 minutes" : "15–25 minutes";
    return { title: "Order placed · Stay&Dine", html: `<section class="section"><div class="wrap"><div class="confirm">
      <span class="tick"><i class="bi bi-bag-check"></i></span><h1 style="font-size:2rem">Order received</h1>
      <p class="muted">${o.mode === "Room Service" ? `On its way to Room ${o.roomNo}` : o.mode === "Takeaway" ? "We'll have it ready at the counter" : "The kitchen is preparing it for your table"} in ${eta}.</p><span class="ref">${o.id}</span>
      <div class="panel panel-tight" style="width:100%;text-align:left"><div class="sum">${o.items.map(it => `<div><span>${it.qty}× ${esc(Store.dish(it.id).name)}</span><span class="num">${money2(Store.dish(it.id).price * it.qty)}</span></div>`).join("")}
        <div class="total"><span>${o.chargeToRoom ? "Charged to your room bill" : "Added to your bill"}</span><span class="num">${money2(sub * (1 + HOTEL.serviceRate) * (1 + HOTEL.taxRate))}</span></div></div></div>
      <div class="row" style="justify-content:center"><a class="btn btn-primary" href="#/bill"><i class="bi bi-wallet2"></i>View my bill</a><a class="btn btn-ghost" href="#/profile/orders"><i class="bi bi-receipt"></i>My orders</a><a class="btn btn-ghost" href="#/restaurant"><i class="bi bi-arrow-left"></i>Back to menu</a></div>
    </div></div></section>` };
  };

  // ======================= TABLE RESERVATION =======================
  M.reserve = () => {
    const d = Store.db.resDraft || (Store.db.resDraft = { date: U().iso(U().today()), time: "19:30", people: 2, notes: "" });
    const times = Config.slots(), R = Store.db.settings.restaurant;
    return { title: "Reserve a table · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/restaurant">Restaurant</a><i class="bi bi-chevron-right"></i>Reserve a table</div><h1>Reserve a table</h1>
        <p>Lunch ${esc(R.lunch)}, dinner ${esc(R.dinner)}. Hotel guests can charge the meal to their room.</p></div></div></header>
      <section class="section-sm"><div class="wrap split">
        <form class="panel stack" id="rsf" novalidate style="gap:20px"><h2>Your reservation</h2>
          <div class="form-grid"><div class="field"><label for="r-date">Date</label><input class="input" type="date" id="r-date" value="${d.date}" min="${U().iso(U().today())}"></div>
            <div class="field"><label for="r-people">Number of people</label><select class="input" id="r-people">${Array.from({ length: Math.min(20, R.maxParty || 8) }, (_, i) => i + 1).map(n => `<option ${+d.people === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
            <div class="field full"><label>Time</label><div class="row" style="gap:8px" id="r-times">${times.map(t => `<button type="button" class="chip ${d.time === t ? "on" : ""}" data-t="${t}">${t}</button>`).join("")}</div></div>
            <div class="field full"><label for="r-notes">Occasion or requests <span class="subtle" style="font-weight:400">(optional)</span></label><input class="input" id="r-notes" placeholder="Birthday, window seat, high chair…" value="${esc(d.notes)}"></div></div>
          <div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
          <div class="row"><button class="btn btn-primary btn-lg" type="submit"><i class="bi bi-calendar-check"></i>Reserve table</button><a class="btn btn-ghost btn-lg" href="#/restaurant"><i class="bi bi-x-circle"></i>Cancel</a></div>
        </form>
        <aside class="stack" style="gap:16px"><div style="border-radius:var(--r-lg);overflow:hidden;aspect-ratio:4/3"><img src="assets/img/resto.jpg" alt="" style="width:100%;height:100%;object-fit:cover"></div>
          <div class="panel panel-tight stack" id="r-sum" style="gap:8px"></div></aside>
      </div></section>`,
      mount(root) {
        const sum = () => { root.querySelector("#r-sum").innerHTML = `<b>Stay&amp;Dine Kitchen</b><div class="sum"><div><span class="muted">Date</span><span>${UI.date(d.date, { weekday: "long", month: "long", day: "numeric" })}</span></div><div><span class="muted">Time</span><span>${d.time}</span></div><div><span class="muted">Party</span><span>${d.people} ${+d.people === 1 ? "person" : "people"}</span></div></div>`; };
        root.querySelectorAll("#r-times .chip").forEach(c => c.onclick = () => { d.time = c.dataset.t; root.querySelectorAll("#r-times .chip").forEach(x => x.classList.toggle("on", x === c)); Store.save(); sum(); });
        root.querySelector("#r-date").onchange = e => { d.date = e.target.value; Store.save(); sum(); };
        root.querySelector("#r-people").onchange = e => { d.people = +e.target.value; Store.save(); sum(); };
        root.querySelector("#r-notes").oninput = e => { d.notes = e.target.value; Store.save(); };
        sum();
        root.querySelector("#rsf").onsubmit = e => {
          e.preventDefault(); const err = root.querySelector("[data-err]"); err.textContent = "";
          const now = new Date(); if (d.date === U().iso(U().today()) && +d.time.slice(0, 2) * 60 + +d.time.slice(3) < now.getHours() * 60 + now.getMinutes()) { err.textContent = "That time has passed today. Pick a later time or another day."; return; }
          UI.requireAuth("Log in to reserve your table", async user => {
            let r;
            try { r = await Store.reserve({ userId: user.id, guestName: user.name, date: d.date, time: d.time, people: d.people, notes: d.notes }); }
            catch (ex) { err.textContent = ex.message; return; }
            Store.db.resDraft = null; Store.save();
            const m = UI.modal(`<div class="confirm" style="gap:12px"><span class="tick"><i class="bi bi-calendar-check"></i></span><h2>Table reserved</h2><p class="muted">${r.people} ${+r.people === 1 ? "person" : "people"} · ${UI.date(r.date, { weekday: "long", month: "long", day: "numeric" })} at ${r.time}</p><span class="ref">${r.id}</span>
              <div class="row" style="justify-content:center"><a class="btn btn-primary" href="#/restaurant" id="m-menu"><i class="bi bi-cup-hot"></i>Pre-order from the menu</a><a class="btn btn-ghost" href="#/profile/reservations" id="m-res">My reservations</a></div></div>`);
            m.el.querySelectorAll("a").forEach(a => a.addEventListener("click", m.close));
          });
        };
      } };
  };
})();
