/* Stay&Dine — guest pages: Home, Rooms, Room details, Booking, Login/Register, Reviews, My Bill, Profile */
(function () {
  const { ROOMS, AMENITIES, DISHES, HOTEL } = window.SD_DATA;
  const { esc, money, money2 } = UI;
  const U = () => Store.util;
  const P = window.Pages = {};

  // ---------- shared pieces ----------
  P.aiPriceFor = (r, date) => Models.price({ room_type: r.id, date: date || U().iso(U().today()) });
  const roomCard = (r, opts = {}) => {
    const ai = P.aiPriceFor(r, opts.date); const cur = Store.roomPrice(r);
    return `<article class="room-card">
      <a class="ph" href="#/rooms/${r.id}" aria-label="${esc(r.name)}"><img src="${r.img}" alt="${esc(r.name)}" loading="lazy"><span class="badge tag b-gray">${r.type}</span></a>
      <div class="top"><div><h3>${esc(r.name)}</h3><div class="meta" style="margin-top:4px"><span><i class="bi bi-person"></i>Up to ${r.guests}</span><span>${r.bed}</span><span>${r.size} m²</span></div></div>
        <span class="rating"><i class="bi bi-star-fill"></i>${r.rating}</span></div>
      <div class="amen">${r.amenities.slice(0, 6).map(a => `<span title="${AMENITIES[a][1]}"><i class="bi ${AMENITIES[a][0]}"></i></span>`).join("")}</div>
      <div class="price-line"><span class="now num">${money(cur)}</span><span class="per">/ night</span>
        ${ai.suggested_price === cur ? `<span class="badge b-ai" title="Dynamic pricing model"><i class="bi bi-stars"></i>AI-checked rate</span>` : `<span class="badge b-ai" title="Dynamic pricing model: ${esc(ai.factors.map(f => f.factor + " " + (f.effect > 0 ? "+" : "") + f.effect + "%").join(", "))}"><i class="bi bi-stars"></i>AI suggested ${money(ai.suggested_price)}</span>`}</div>
      <div class="actions"><a class="btn btn-ghost" href="#/rooms/${r.id}"><i class="bi bi-eye"></i>View details</a>
        <button class="btn btn-primary" data-book="${r.id}"><i class="bi bi-calendar-check"></i>Book now</button></div>
    </article>`;
  };
  P.recCard = (item) => {
    if (item.type === "room") {
      const r = Store.room(item.id);
      return `<a class="rec-card" href="#/rooms/${r.id}"><div class="ph"><img src="${r.img}" alt="" loading="lazy"><span class="badge b-blue" style="background:rgba(255,255,255,.95)"><i class="bi bi-door-open"></i>Room</span></div>
        <div class="bd"><b>${esc(r.name)}</b><span class="subtle">${money(Store.roomPrice(r))} / night · ${r.bed}</span><span class="why"><i class="bi bi-stars"></i>${esc(item.reason)}</span></div></a>`;
    }
    const d = Store.dish(item.id);
    return `<div class="rec-card" data-dish="${d.id}" tabindex="0"><div class="ph"><img src="${d.img}" alt="" loading="lazy"><span class="badge b-ai" style="background:rgba(255,255,255,.95)"><i class="bi bi-cup-hot"></i>${d.cat}</span></div>
      <div class="bd"><div class="row" style="justify-content:space-between"><b>${esc(d.name)}</b><span class="num" style="font-weight:600">${money(d.price)}</span></div>
      <span class="why"><i class="bi bi-stars"></i>${esc(item.reason)}</span>
      <button class="btn btn-ghost btn-sm" data-add="${d.id}" style="margin-top:10px"><i class="bi bi-cart-plus"></i>Add to cart</button></div></div>`;
  };
  P.bindCommon = (root) => {
    root.querySelectorAll("[data-book]").forEach(b => b.onclick = () => { const q = Store.db.draft?.roomId === b.dataset.book ? "" : ""; UI.go("/book/" + b.dataset.book + q); });
    root.querySelectorAll("[data-add]").forEach(b => b.onclick = e => { e.stopPropagation(); Store.addToCart(b.dataset.add); UI.toast(`${esc(Store.dish(b.dataset.add).name)} added to your cart`, "ok"); UI.renderNav(); });
  };
  const defaultDates = () => { const t = U().today(); return { a: U().iso(U().addDays(t, 1)), b: U().iso(U().addDays(t, 3)) }; };

  // ======================= HOME =======================
  P.home = () => {
    const d = Store.db.draft || {}; const dd = defaultDates();
    return { title: "Stay&Dine · Hotel & Kitchen", html: `
    <section class="hero"><div class="hero-img"><img src="assets/img/pool.jpg" alt="The Stay&Dine pool courtyard at night"></div>
      <div class="wrap"><span class="eyebrow" style="color:var(--gold)">Ocean Drive · Miami Beach</span>
        <h1 style="margin-top:12px">Stay. Dine. <em>Powered by AI.</em></h1>
        <p class="lead">Book your room, order dinner to it, and settle one bill. Our AI concierge handles the details while you enjoy the stay.</p>
        <form class="searchbar" id="hsearch" aria-label="Search rooms">
          <div class="sb"><label for="h-in"><i class="bi bi-calendar-event"></i>Check-in</label><input id="h-in" type="date" value="${d.checkIn || dd.a}" min="${U().iso(U().today())}"></div>
          <div class="sb"><label for="h-out"><i class="bi bi-calendar-event"></i>Check-out</label><input id="h-out" type="date" value="${d.checkOut || dd.b}"></div>
          <div class="sb"><label for="h-g"><i class="bi bi-people"></i>Guests</label><select id="h-g">${[1, 2, 3, 4].map(n => `<option ${+(d.guests || 2) === n ? "selected" : ""} value="${n}">${n} guest${n > 1 ? "s" : ""}</option>`).join("")}</select></div>
          <button class="btn btn-gold btn-lg" type="submit"><i class="bi bi-search"></i>Search rooms</button>
        </form></div></section>

    <section class="section"><div class="wrap duo">
      <a class="duo-card" href="#/rooms"><img src="assets/img/room_ocean_king.jpg" alt=""><div class="in"><h3><i class="bi bi-door-open"></i>Book a Room</h3>
        <p>Six room types from ${money(Math.min(...ROOMS.map(r => Store.roomPrice(r))))} a night, priced daily by our AI to give you a fair rate.</p><span class="btn btn-gold">Explore rooms <i class="bi bi-arrow-right"></i></span></div></a>
      <a class="duo-card" href="#/restaurant"><img src="assets/img/resto.jpg" alt=""><div class="in"><h3><i class="bi bi-cup-hot"></i>Order Food</h3>
        <p>Dine in, take away, or have it brought to your room and added to your bill. Kitchen open ${HOTEL.restaurant}.</p><span class="btn btn-gold">See the menu <i class="bi bi-arrow-right"></i></span></div></a>
    </div></section>

    <section class="section-sm"><div class="wrap">
      <div class="section-head"><div><div class="ai-head"><span class="ai-spark"><i class="bi bi-stars"></i></span><h2>Recommended for you</h2></div>
        <p class="muted" id="rec-sub">Picked by our recommendation model from the time of day${Store.user() ? ", your past orders and favourites" : " and what guests love this week"}.</p></div>
        <a class="btn btn-quiet" href="#/restaurant">Full menu <i class="bi bi-arrow-right"></i></a></div>
      <div class="rail" id="recs">${Array.from({ length: 4 }, () => `<div class="rec-card" style="min-height:300px;background:var(--surface);border:0"></div>`).join("")}</div>
    </div></section>

    <section class="section"><div class="wrap connected">
      <div class="photo"><img src="assets/img/hero.jpg" alt="The Stay&Dine lobby lounge" loading="lazy"></div>
      <div><span class="eyebrow">One stay, one account</span><h2 style="margin-top:10px">Your room and your table, connected</h2>
        <p class="muted" style="margin-top:12px">Everything you book or order lives on the same guest account, so nothing needs re-entering and checkout takes seconds.</p>
        <div class="flow">
          <div class="flow-step"><span class="n">1</span><div><b>Book your room</b><span class="muted">Pick dates and a room at today's AI-suggested rate.</span></div></div>
          <div class="flow-step"><span class="n">2</span><div><b>Order to your room</b><span class="muted">Choose Room Service at checkout and the charge goes on your room.</span></div></div>
          <div class="flow-step"><span class="n">3</span><div><b>Ask the concierge</b><span class="muted">“Bring two lattes to my room” works in the chat, too.</span></div></div>
          <div class="flow-step"><span class="n">4</span><div><b>Pay one bill</b><span class="muted">Room nights and restaurant orders, together with taxes, in one place.</span></div></div>
        </div></div></div></section>

    <section class="section-sm" style="padding-bottom:72px"><div class="wrap features">
      <div class="feature"><span class="ico"><i class="bi bi-chat-dots"></i></span><h3>AI Chatbot</h3><p class="muted">Books rooms, orders food, reserves tables and answers questions, any time of day.</p><a href="#/assistant" style="font-weight:600;font-size:.9rem">Open the assistant <i class="bi bi-arrow-right"></i></a></div>
      <div class="feature"><span class="ico"><i class="bi bi-graph-up-arrow"></i></span><h3>Smart Pricing</h3><p class="muted">Rates adjust to occupancy, season and day of the week, and we show you why.</p><a href="#/rooms" style="font-weight:600;font-size:.9rem">See today's rates <i class="bi bi-arrow-right"></i></a></div>
      <div class="feature"><span class="ico"><i class="bi bi-stars"></i></span><h3>Smart Recommendations</h3><p class="muted">Dishes and rooms suggested from your history, preferences and the time of day.</p><a href="#/restaurant" style="font-weight:600;font-size:.9rem">AI picks for you <i class="bi bi-arrow-right"></i></a></div>
    </div></section>`,
    mount(root) {
      root.querySelector("#hsearch").onsubmit = e => {
        e.preventDefault(); const a = root.querySelector("#h-in").value, b = root.querySelector("#h-out").value, g = root.querySelector("#h-g").value;
        if (b <= a) { UI.toast("Check-out must be after check-in", "bad"); return; }
        Store.db.draft = { ...(Store.db.draft || {}), checkIn: a, checkOut: b, guests: +g }; Store.save(); UI.go("/rooms");
      };
      const inp = root.querySelector("#h-in"), out = root.querySelector("#h-out");
      inp.onchange = () => { if (out.value <= inp.value) out.value = U().iso(U().addDays(U().parse(inp.value), 2)); out.min = U().iso(U().addDays(U().parse(inp.value), 1)); };
      API.recommend(Store.user()?.id).then(r => {
        const items = [...r.dishes.slice(0, 3), r.rooms[0], r.dishes[3]].filter(Boolean);
        const el = root.querySelector("#recs"); if (!el) return; el.innerHTML = items.map(P.recCard).join(""); P.bindCommon(el);
      });
    } };
  };

  // ======================= ROOMS =======================
  P.rooms = () => {
    const d = Store.db.draft || {}; const dd = defaultDates();
    const f = { type: d.fType || "All", max: d.fMax || 500, checkIn: d.checkIn || dd.a, checkOut: d.checkOut || dd.b, guests: d.guests || 2 };
    return { title: "Rooms & Suites · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/">Home</a><i class="bi bi-chevron-right"></i>Rooms</div>
        <h1>Rooms &amp; suites</h1><p>Every rate below is checked daily by our dynamic pricing model against occupancy, season and demand.</p></div></div></header>
      <section class="section-sm"><div class="wrap stack" style="gap:28px">
        <form class="filterbar" id="rf">
          <div class="field"><label for="f-type">Room type</label><select class="input" id="f-type">${["All", "Standard", "Deluxe", "Suite"].map(t => `<option ${f.type === t ? "selected" : ""}>${t}</option>`).join("")}</select></div>
          <div class="field"><label for="f-in">Check-in</label><input class="input" type="date" id="f-in" value="${f.checkIn}" min="${U().iso(U().today())}"></div>
          <div class="field"><label for="f-out">Check-out</label><input class="input" type="date" id="f-out" value="${f.checkOut}"></div>
          <div class="field"><label for="f-g">Guests</label><select class="input" id="f-g">${[1, 2, 3, 4].map(n => `<option ${+f.guests === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
          <div class="range-wrap"><label for="f-max" style="font-size:.8rem;font-weight:600;color:var(--ink-2)">Max price per night</label>
            <input type="range" id="f-max" min="150" max="500" step="10" value="${f.max}"><div class="vals"><span>$150</span><b id="f-maxv" class="num" style="color:var(--ink)">${money(f.max)}</b></div></div>
        </form>
        <div class="row" style="justify-content:space-between"><span class="muted" id="rcount"></span><span class="subtle" id="rnights"></span></div>
        <div class="rooms-grid" id="rgrid"></div>
      </div></section>`,
      mount(root) {
        const grid = root.querySelector("#rgrid");
        const render = () => {
          const v = { type: root.querySelector("#f-type").value, max: +root.querySelector("#f-max").value, checkIn: root.querySelector("#f-in").value, checkOut: root.querySelector("#f-out").value, guests: +root.querySelector("#f-g").value };
          if (v.checkOut <= v.checkIn) { v.checkOut = U().iso(U().addDays(U().parse(v.checkIn), 1)); root.querySelector("#f-out").value = v.checkOut; }
          root.querySelector("#f-maxv").textContent = money(v.max);
          Store.db.draft = { ...(Store.db.draft || {}), fType: v.type, fMax: v.max, checkIn: v.checkIn, checkOut: v.checkOut, guests: v.guests }; Store.save();
          const list = ROOMS.filter(r => (v.type === "All" || r.type === v.type) && Store.roomPrice(r) <= v.max && r.guests >= v.guests);
          const n = U().nights(v.checkIn, v.checkOut);
          root.querySelector("#rcount").textContent = `${list.length} room${list.length === 1 ? "" : "s"} available`;
          root.querySelector("#rnights").textContent = `${UI.date(v.checkIn)} – ${UI.date(v.checkOut)} · ${n} night${n > 1 ? "s" : ""}`;
          grid.innerHTML = list.length ? list.map(r => roomCard(r, { date: v.checkIn })).join("") :
            `<div class="empty" style="grid-column:1/-1"><span class="ico"><i class="bi bi-door-closed"></i></span><b>No rooms match these filters</b><span>Try a higher price limit or fewer guests.</span><button class="btn btn-ghost" id="freset">Reset filters</button></div>`;
          P.bindCommon(grid); const rs = grid.querySelector("#freset"); if (rs) rs.onclick = () => { root.querySelector("#f-type").value = "All"; root.querySelector("#f-max").value = 500; root.querySelector("#f-g").value = 1; render(); };
        };
        root.querySelector("#rf").addEventListener("input", render); render();
      } };
  };

  // ======================= ROOM DETAILS =======================
  P.roomDetail = ({ id }) => {
    const r = Store.room(id); if (!r) return P.notFound();
    const d = Store.db.draft || {}; const dd = defaultDates();
    const a = d.checkIn || dd.a, b = d.checkOut || dd.b;
    return { title: r.name + " · Stay&Dine", html: `
      <section class="section-sm"><div class="wrap">
        <div class="crumbs"><a href="#/">Home</a><i class="bi bi-chevron-right"></i><a href="#/rooms">Rooms</a><i class="bi bi-chevron-right"></i>${esc(r.name)}</div>
        <div class="gallery" style="margin-top:8px">${r.gallery.map(g => `<img src="assets/img/${g}.jpg" alt="">`).join("")}</div>
        <div class="detail" style="margin-top:36px">
          <div><div class="row"><span class="badge b-gray">${r.type}</span><span class="rating"><i class="bi bi-star-fill"></i>${r.rating} <span class="subtle" style="font-weight:400">(${r.reviews} reviews)</span></span></div>
            <h1 style="font-size:clamp(1.8rem,3vw,2.4rem);margin-top:10px">${esc(r.name)}</h1>
            <p class="muted" style="margin-top:12px;max-width:62ch">${esc(r.desc)}</p>
            <div class="spec"><div><span class="subtle">Size</span><b>${r.size} m²</b></div><div><span class="subtle">Bed</span><b>${r.bed}</b></div><div><span class="subtle">Sleeps</span><b>${r.guests} guests</b></div><div><span class="subtle">Floor</span><b>${r.floor}${r.floor > 10 ? " (top)" : ""}</b></div></div>
            <h3>What's in the room</h3><div class="amen-list">${r.amenities.map(x => `<div><i class="bi ${AMENITIES[x][0]}"></i>${AMENITIES[x][1]}</div>`).join("")}</div>
            <div class="note gold" style="margin-top:28px"><i class="bi bi-cup-hot"></i><span>Staying here? Order from Stay&amp;Dine Kitchen to your room at any hour, and it's added to your room bill.</span></div>
          </div>
          <aside class="book-panel" aria-label="Book this room">
            <div class="price-line"><span class="now num" id="d-price">${money(Store.roomPrice(r))}</span><span class="per">/ night</span></div>
            <div class="ai-price" id="d-ai"></div>
            <div class="form-grid"><div class="field"><label for="d-in">Check-in</label><input class="input" type="date" id="d-in" value="${a}" min="${U().iso(U().today())}"></div>
              <div class="field"><label for="d-out">Check-out</label><input class="input" type="date" id="d-out" value="${b}"></div>
              <div class="field full"><label for="d-g">Guests</label><select class="input" id="d-g">${Array.from({ length: r.guests }, (_, i) => `<option ${+(d.guests || 2) === i + 1 ? "selected" : ""} value="${i + 1}">${i + 1} guest${i ? "s" : ""}</option>`).join("")}</select></div></div>
            <div class="sum" id="d-sum"></div>
            <button class="btn btn-primary btn-lg btn-block" id="d-book"><i class="bi bi-calendar-check"></i>Book now</button>
            <p class="subtle" style="text-align:center">Free cancellation up to 48 hours before check-in</p>
          </aside></div></div></section>`,
      mount(root) {
        const upd = () => {
          const ci = root.querySelector("#d-in").value; let co = root.querySelector("#d-out").value;
          if (co <= ci) { co = U().iso(U().addDays(U().parse(ci), 1)); root.querySelector("#d-out").value = co; }
          const ai = P.aiPriceFor(r, ci), n = U().nights(ci, co), rate = Store.roomPrice(r), sub = rate * n, tax = sub * HOTEL.taxRate;
          root.querySelector("#d-ai").innerHTML = `<div class="h"><i class="bi bi-stars"></i>AI suggested rate for ${UI.date(ci)}: ${money(ai.suggested_price)}</div><ul>${ai.factors.map(f => `<li>${esc(f.factor)}: ${f.effect >= 0 ? "+" : ""}${f.effect}%</li>`).join("")}</ul>`;
          root.querySelector("#d-sum").innerHTML = `<div><span class="muted">${money(rate)} × ${n} night${n > 1 ? "s" : ""}</span><span class="num">${money2(sub)}</span></div><div><span class="muted">Taxes (${Math.round(HOTEL.taxRate * 100)}%)</span><span class="num">${money2(tax)}</span></div><div class="total"><span>Total</span><span class="num">${money2(sub + tax)}</span></div>`;
          Store.db.draft = { ...(Store.db.draft || {}), roomId: r.id, checkIn: ci, checkOut: co, guests: +root.querySelector("#d-g").value }; Store.save();
        };
        ["#d-in", "#d-out", "#d-g"].forEach(s => root.querySelector(s).addEventListener("change", upd)); upd();
        root.querySelector("#d-book").onclick = () => UI.go("/book/" + r.id);
      } };
  };

  // ======================= BOOKING =======================
  P.book = ({ id }) => {
    const r = Store.room(id); if (!r) return P.notFound();
    const u = Store.user(); const d = Store.db.draft || {}; const dd = defaultDates();
    const v = { checkIn: d.checkIn || dd.a, checkOut: d.checkOut || dd.b, guests: Math.min(d.guests || 2, r.guests), requests: d.requests || "", name: d.guestName || u?.name || "" };
    return { title: "Book " + r.name + " · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/rooms">Rooms</a><i class="bi bi-chevron-right"></i><a href="#/rooms/${r.id}">${esc(r.name)}</a><i class="bi bi-chevron-right"></i>Booking</div>
        <h1>Complete your booking</h1><p>${u ? `Booking as ${esc(u.name)}.` : "You can fill this in now. We'll ask you to log in when you confirm, and keep everything you've entered."}</p></div></div></header>
      <section class="section-sm"><div class="wrap split">
        <form class="panel stack" id="bform" novalidate style="gap:20px">
          <h2>Guest &amp; stay details</h2>
          <div class="form-grid">
            <div class="field full"><label for="b-name">Guest name</label><input class="input" id="b-name" name="guestName" value="${esc(v.name)}" placeholder="Full name as on ID" autocomplete="name"></div>
            <div class="field"><label for="b-in">Check-in</label><input class="input" type="date" id="b-in" name="checkIn" value="${v.checkIn}" min="${U().iso(U().today())}"></div>
            <div class="field"><label for="b-out">Check-out</label><input class="input" type="date" id="b-out" name="checkOut" value="${v.checkOut}"></div>
            <div class="field"><label for="b-room">Room type</label><select class="input" id="b-room" name="roomId">${ROOMS.map(x => `<option value="${x.id}" ${x.id === r.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
            <div class="field"><label for="b-g">Number of guests</label><select class="input" id="b-g" name="guests">${[1, 2, 3, 4].map(n => `<option ${v.guests === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
            <div class="field full"><label for="b-req">Special requests <span class="subtle" style="font-weight:400">(optional)</span></label><textarea class="input" id="b-req" name="requests" placeholder="Early check-in, high floor, airport pickup…">${esc(v.requests)}</textarea></div>
          </div>
          <div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
          <div class="row"><button class="btn btn-primary btn-lg" type="submit"><i class="bi bi-check-circle"></i>Confirm booking</button>
            <a class="btn btn-ghost btn-lg" href="#/rooms/${r.id}"><i class="bi bi-x-circle"></i>Cancel</a></div>
        </form>
        <aside class="stack" style="gap:16px"><div class="panel panel-tight stack" id="bsum"></div>
          <div class="note"><i class="bi bi-shield-check"></i><span>Pay at the end of your stay. Room and restaurant charges appear on one bill.</span></div></aside>
      </div></section>`,
      mount(root) {
        const form = root.querySelector("#bform");
        const read = () => Object.fromEntries(new FormData(form));
        const upd = () => {
          const f = read(); const rr = Store.room(f.roomId);
          if (f.checkOut <= f.checkIn) { form.checkOut.value = U().iso(U().addDays(U().parse(f.checkIn), 1)); f.checkOut = form.checkOut.value; }
          const n = U().nights(f.checkIn, f.checkOut), rate = Store.roomPrice(rr), sub = n * rate;
          root.querySelector("#bsum").innerHTML = `<div class="mini-room"><img src="${rr.img}" alt=""><div><b>${esc(rr.name)}</b><div class="subtle">${rr.bed} · ${rr.size} m²</div></div></div>
            <div class="sum"><div><span class="muted">Dates</span><span>${UI.date(f.checkIn)} – ${UI.date(f.checkOut)}</span></div><div><span class="muted">Guests</span><span>${f.guests}</span></div>
            <div><span class="muted">${money(rate)} × ${n} night${n > 1 ? "s" : ""}</span><span class="num">${money2(sub)}</span></div><div><span class="muted">Taxes (${Math.round(HOTEL.taxRate * 100)}%)</span><span class="num">${money2(sub * HOTEL.taxRate)}</span></div>
            <div class="total"><span>Total</span><span class="num">${money2(sub * (1 + HOTEL.taxRate))}</span></div></div>
            <span class="badge b-ai" style="align-self:flex-start"><i class="bi bi-stars"></i>Rate reviewed by our AI pricing model</span>`;
          if (+f.guests > rr.guests) { form.guests.value = rr.guests; }
          Store.db.draft = { ...(Store.db.draft || {}), ...f, guests: +form.guests.value, guestName: f.guestName }; Store.save();
        };
        form.addEventListener("input", upd); form.addEventListener("change", upd); upd();
        form.onsubmit = e => {
          e.preventDefault(); const err = root.querySelector("[data-err]"); err.textContent = ""; form.guestName.classList.remove("invalid");
          const f = read(); const rr = Store.room(f.roomId);
          if (!f.guestName.trim()) { form.guestName.classList.add("invalid"); err.textContent = "Enter the guest name for the booking."; form.guestName.focus(); return; }
          if (+f.guests > rr.guests) { err.textContent = `${rr.name} sleeps up to ${rr.guests}. Choose a larger room or fewer guests.`; return; }
          UI.requireAuth("Log in to confirm your booking", async user => {
            const btn = form.querySelector("[type=submit]"), label = btn.innerHTML; btn.innerHTML = UI.spinner("Confirming"); btn.disabled = true;
            const rate = Store.roomPrice(rr);
            const data = { userId: user.id, guestName: f.guestName.trim(), roomId: rr.id, checkIn: f.checkIn, checkOut: f.checkOut, guests: +f.guests, requests: f.requests.trim(), rate, deposit: false, created: U().iso(U().today()) };
            const risk = await API.predictCancellation(data); // AI cancellation module: stored for staff only
            let b;
            try { b = await Store.createBooking({ ...data, risk: { level: risk.level, p: risk.probability, reasons: risk.reasons } }); }
            catch (ex) { err.textContent = ex.message; btn.innerHTML = label; btn.disabled = false; return; }   // e.g. fully booked for those dates
            Store.db.draft = null; Store.save(); UI.go("/booked/" + b.id);
          });
        };
      } };
  };

  P.booked = ({ id }) => {
    const b = Store.db.bookings.find(x => x.id === id); const u = Store.user();
    if (!b || !u || b.userId !== u.id) return P.notFound();
    const r = Store.room(b.roomId), n = U().nights(b.checkIn, b.checkOut);
    return { title: "Booking confirmed · Stay&Dine", html: `<section class="section"><div class="wrap"><div class="confirm">
      <span class="tick"><i class="bi bi-check-lg"></i></span><h1 style="font-size:2rem">You're booked, ${esc(u.name.split(" ")[0])}</h1>
      <p class="muted">${esc(r.name)}, Room ${b.roomNo} · ${UI.date(b.checkIn)} – ${UI.date(b.checkOut)} · ${n} night${n > 1 ? "s" : ""} · ${b.guests} guest${b.guests > 1 ? "s" : ""}</p>
      <span class="ref">${b.id}</span>
      <div class="panel panel-tight" style="width:100%;text-align:left;margin-top:12px"><div class="sum">
        <div><span class="muted">${money(b.rate)} × ${n} nights</span><span class="num">${money2(b.rate * n)}</span></div><div><span class="muted">Taxes</span><span class="num">${money2(b.rate * n * HOTEL.taxRate)}</span></div>
        <div class="total"><span>Added to your bill</span><span class="num">${money2(b.rate * n * (1 + HOTEL.taxRate))}</span></div></div></div>
      <div class="note gold" style="text-align:left;width:100%"><i class="bi bi-cup-hot"></i><span>During your stay you can order food to Room ${b.roomNo}. It's charged to this same bill.</span></div>
      <div class="row" style="justify-content:center;margin-top:8px"><a class="btn btn-primary" href="#/restaurant"><i class="bi bi-cup-hot"></i>Order to my room</a><a class="btn btn-ghost" href="#/profile/bookings"><i class="bi bi-calendar3"></i>My bookings</a><a class="btn btn-ghost" href="#/bill"><i class="bi bi-wallet2"></i>View bill</a></div>
    </div></div></section>` };
  };

  // ======================= AUTH PAGES =======================
  const authPage = mode => (params, q) => ({ title: (mode === "login" ? "Log in" : "Create account") + " · Stay&Dine", bare: true, html: `
    <div class="auth"><div class="side"><img src="assets/img/${mode === "login" ? "hero" : "room_signature_suite"}.jpg" alt=""><div class="in"><span class="eyebrow" style="color:var(--gold)">Stay&amp;Dine</span>
      <h2 style="margin-top:10px">${mode === "login" ? "Your room, your table and your bill in one place." : "Join once. Book rooms, order food and pay one bill."}</h2>
      <p>Browsing is open to everyone. You only need an account to book, order, reserve or review.</p></div></div>
      <div class="form"><div id="authbox"></div></div></div>`,
    mount(root) {
      const box = root.querySelector("#authbox"); box.innerHTML = UI.authForm(mode); const ret = q.return ? decodeURIComponent(q.return) : null;
      UI.bindAuth(box, user => UI.go(ret || (user.role === "admin" ? "/admin" : "/profile")));
    } });
  P.login = authPage("login"); P.register = authPage("register");

  // ======================= REVIEWS =======================
  P.reviews = () => {
    const list = Store.db.reviews;
    return { title: "Guest reviews · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/">Home</a><i class="bi bi-chevron-right"></i>Reviews</div>
        <h1>Guest reviews</h1><p>Every review is read by our sentiment model, so the team sees what guests feel in real time.</p></div></div></header>
      <section class="section-sm"><div class="wrap rev-layout">
        <div class="stack" style="gap:20px">
          <div class="overview" id="rv-over"></div>
          <form class="panel stack" id="rvform" novalidate style="gap:16px">
            <h2>Write your review</h2>
            <div class="field"><label>Your rating</label><div class="stars" id="rv-stars" role="radiogroup" aria-label="Star rating">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-s="${n}" aria-label="${n} star${n > 1 ? "s" : ""}"><i class="bi bi-star-fill"></i></button>`).join("")}</div></div>
            <div class="field"><label for="rv-about">About</label><div class="seg" id="rv-about">${["Hotel", "Restaurant"].map((x, i) => `<button type="button" class="${i ? "" : "on"}" data-v="${x}"><i class="bi ${i ? "bi-cup-hot" : "bi-door-open"}"></i>${x}</button>`).join("")}</div></div>
            <div class="field"><label for="rv-text">Your review</label><textarea class="input" id="rv-text" placeholder="Write your review. What did you love, and what could be better?"></textarea></div>
            <div id="rv-result"></div>
            <div class="err" data-err style="color:var(--error);font-size:.85rem"></div>
            <div class="row"><button type="button" class="btn btn-ghost" id="rv-analyze"><i class="bi bi-graph-up"></i>Analyze sentiment</button>
              <button type="submit" class="btn btn-primary"><i class="bi bi-send"></i>Post review</button></div>
            <p class="subtle">Anyone can analyse a draft. You'll be asked to log in when you post.</p>
          </form>
        </div>
        <div><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2>Recent reviews</h2>
          <div class="seg" id="rv-filter"><button class="on" data-f="all">All</button><button data-f="Positive"><i class="bi bi-emoji-smile"></i>Positive</button><button data-f="Negative"><i class="bi bi-emoji-frown"></i>Negative</button></div></div>
          <div id="rv-list"></div></div>
      </div></section>`,
      mount(root) {
        list.forEach(r => { if (!r.sentiment) r.sentiment = Models.sentiment(r.text); }); Store.save();
        let stars = 0, about = "Hotel", filter = "all", lastResult = null;
        const over = () => {
          const L = Store.db.reviews.filter(r => !r.hidden), avg = L.reduce((s, r) => s + r.stars, 0) / L.length, pos = L.filter(r => r.sentiment?.label === "Positive").length;
          root.querySelector("#rv-over").innerHTML = `<div><div class="big num">${avg.toFixed(1)}</div><div class="stars-s" style="color:var(--gold)">${UI.stars(avg)}</div><div class="subtle">${L.length} reviews</div></div>
            <div class="stack" style="gap:10px"><div class="bars">${[5, 4, 3, 2, 1].map(n => { const c = L.filter(r => r.stars === n).length; return `<div><span>${n} ★</span><span class="tr"><span style="width:${c / L.length * 100}%"></span></span><span class="num">${c}</span></div>`; }).join("")}</div>
            <span class="badge b-ok" style="align-self:flex-start"><i class="bi bi-emoji-smile"></i>${Math.round(pos / L.length * 100)}% positive sentiment</span></div>`;
        };
        const renderList = () => {
          const L = Store.db.reviews.filter(r => !r.hidden && (filter === "all" || r.sentiment?.label === filter));
          root.querySelector("#rv-list").innerHTML = L.map(r => `<article class="review"><div class="hd"><span class="avatar" style="background:var(--blue-50);color:var(--blue)">${UI.initials(r.name)}</span><div><div class="who">${esc(r.name)}</div><div class="subtle">${UI.date(r.date, { month: "short", day: "numeric", year: "numeric" })} · ${r.about}</div></div><span class="spacer"></span>${UI.sentBadge(r.sentiment)}</div>
            <div class="stars-s">${UI.stars(r.stars)}</div><p>${esc(r.text)}</p>${r.reply ? `<div class="rv-reply"><b><i class="bi bi-reply"></i> Response from Stay&amp;Dine</b><p>${esc(r.reply)}</p></div>` : ""}</article>`).join("") || `<div class="empty"><span class="ico"><i class="bi bi-chat-square-text"></i></span>No ${filter.toLowerCase()} reviews yet.</div>`;
        };
        over(); renderList();
        const starBtns = root.querySelectorAll("#rv-stars button");
        starBtns.forEach(b => b.onclick = () => { stars = +b.dataset.s; starBtns.forEach(x => x.classList.toggle("on", +x.dataset.s <= stars)); });
        root.querySelectorAll("#rv-about button").forEach(b => b.onclick = () => { about = b.dataset.v; root.querySelectorAll("#rv-about button").forEach(x => x.classList.toggle("on", x === b)); });
        root.querySelectorAll("#rv-filter button").forEach(b => b.onclick = () => { filter = b.dataset.f; root.querySelectorAll("#rv-filter button").forEach(x => x.classList.toggle("on", x === b)); renderList(); });
        const txt = root.querySelector("#rv-text"), res = root.querySelector("#rv-result"), err = root.querySelector("[data-err]");
        const analyze = async () => {
          const t = txt.value.trim(); if (t.length < 8) { err.textContent = "Write at least a sentence so the model has something to read."; txt.focus(); return null; }
          err.textContent = ""; res.innerHTML = `<div class="note">${UI.spinner("Analysing sentiment")}</div>`;
          const s = await API.predictSentiment(t); lastResult = s; const pos = s.label === "Positive";
          res.innerHTML = `<div class="sent-result ${pos ? "pos" : "neg"}"><span class="face"><i class="bi ${pos ? "bi-emoji-smile" : "bi-emoji-frown"}"></i></span>
            <div><b>${s.label}</b> · ${Math.round(s.confidence * 100)}% confidence<div class="bar"><span style="width:0"></span></div><div style="font-size:.75rem;opacity:.8;margin-top:6px">Source: ${API.lastSource}</div></div></div>`;
          requestAnimationFrame(() => res.querySelector(".bar span").style.width = Math.round(s.confidence * 100) + "%");
          return s;
        };
        txt.oninput = () => { lastResult = null; };
        root.querySelector("#rv-analyze").onclick = analyze;
        root.querySelector("#rvform").onsubmit = async e => {
          e.preventDefault();
          if (!stars) { err.textContent = "Choose a star rating."; return; }
          const s = lastResult || await analyze(); if (!s) return;
          UI.requireAuth("Log in to post your review", async user => {
            try { await Store.addReview({ userId: user.id, name: user.name, stars, text: txt.value.trim(), about, sentiment: s }); }
            catch (ex) { err.textContent = ex.message; return; }
            UI.toast("Thanks! Your review is live.", "ok"); txt.value = ""; res.innerHTML = ""; stars = 0; starBtns.forEach(x => x.classList.remove("on")); lastResult = null;
            over(); filter = "all"; root.querySelectorAll("#rv-filter button").forEach((x, i) => x.classList.toggle("on", i === 0)); renderList();
          });
        };
      } };
  };

  // ======================= MY BILL =======================
  P.bill = () => {
    const u = Store.user();
    const b = Store.bill(u.id), stay = Store.activeStay(u.id);
    const line = l => `<tr><td><b style="font-weight:600">${esc(l.label)}</b><div class="subtle">${esc(l.detail)}</div></td><td class="subtle" style="white-space:nowrap">${UI.date(l.date)}</td><td class="subtle">${l.ref}</td><td class="r">${money2(l.amount)}</td></tr>`;
    const paidHist = Store.db.bookings.filter(x => x.userId === u.id && x.paid).length + Store.db.orders.filter(x => x.userId === u.id && x.paid).length;
    return { title: "My bill · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/profile">Account</a><i class="bi bi-chevron-right"></i>My bill</div>
        <h1>My bill</h1><p>Room nights and restaurant orders on one bill.${stay ? ` Current stay: Room ${stay.roomNo}, until ${UI.date(stay.checkOut)}.` : ""}</p></div></div></header>
      <section class="section-sm"><div class="wrap" style="max-width:980px">
      ${b.total === 0 ? `<div class="empty"><span class="ico"><i class="bi bi-check2-circle"></i></span><b>You're all settled</b><span>No outstanding charges${paidHist ? ". Paid items are listed in your profile." : "."}</span><div class="row"><a class="btn btn-primary" href="#/rooms">Book a room</a><a class="btn btn-ghost" href="#/restaurant">Order food</a></div></div>` : `
        <div class="bill"><div class="bill-head"><div><h2>Stay&amp;Dine · Guest folio</h2><div class="meta">${esc(u.name)} · ${esc(u.email)}</div></div><div class="meta" style="text-align:right">Issued ${UI.date(U().iso(U().today()), { month: "long", day: "numeric", year: "numeric" })}<br>Folio ${u.id}-${new Date().getMonth() + 1}${new Date().getDate()}</div></div>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Item</th><th>Date</th><th>Ref</th><th class="r">Amount</th></tr></thead><tbody>
            <tr class="group"><td colspan="4"><i class="bi bi-door-open"></i> Room charges</td></tr>${b.roomLines.map(line).join("") || `<tr><td colspan="4" class="subtle">No room charges</td></tr>`}
            <tr class="group"><td colspan="4"><i class="bi bi-cup-hot"></i> Restaurant orders</td></tr>${b.foodLines.map(line).join("") || `<tr><td colspan="4" class="subtle">No restaurant orders yet</td></tr>`}
            ${b.adjLines.length ? `<tr class="group"><td colspan="4"><i class="bi bi-tag"></i> Discounts &amp; adjustments</td></tr>${b.adjLines.map(line).join("")}` : ""}
          </tbody></table></div>
          <div class="bill-totals"><div><span class="muted">Room charges</span><span>${money2(b.rooms)}</span></div><div><span class="muted">Restaurant</span><span>${money2(b.food)}</span></div>${b.adjust ? `<div><span class="muted">Discounts &amp; adjustments</span><span style="color:var(--success)">${b.adjust < 0 ? "−" : ""}${money2(Math.abs(b.adjust))}</span></div>` : ""}
            <div><span class="muted">Service charge (${Math.round(HOTEL.serviceRate * 100)}%)</span><span>${money2(b.service)}</span></div><div><span class="muted">Taxes (${Math.round(HOTEL.taxRate * 100)}%)</span><span>${money2(b.tax)}</span></div>
            <div class="gt"><span>Total due</span><span>${money2(b.total)}</span></div></div>
          <form class="promo-row" id="promo" novalidate><label for="promo-in" class="subtle">Promo code</label><input class="input" id="promo-in" placeholder="e.g. WELCOME10" autocomplete="off"><button class="btn btn-ghost" type="submit"><i class="bi bi-tag"></i>Apply</button><span class="err" data-perr></span></form>
          <div class="bill-foot"><span class="subtle" style="margin-right:auto"><i class="bi bi-shield-check"></i> Secure checkout</span>
            <button class="btn btn-ghost" id="dl"><i class="bi bi-download"></i>Download invoice</button><button class="btn btn-gold btn-lg" id="pay"><i class="bi bi-credit-card"></i>Pay ${money2(b.total)}</button></div></div>`}
      </div></section>`,
      mount(root) {
        const pay = root.querySelector("#pay"); if (!pay) return;
        root.querySelector("#promo").onsubmit = async e => { e.preventDefault(); const r = await Store.applyPromo(u.id, root.querySelector("#promo-in").value); if (r.error) { root.querySelector("[data-perr]").textContent = r.error; return; } UI.toast(`${esc(r.adjustment.label)} applied: ${money2(-r.adjustment.amount)} off`, "ok"); window.App.route(); };
        pay.onclick = () => {
          const m = UI.modal(`<div class="stack" style="gap:16px"><h2>Confirm payment</h2><p class="muted">Pay ${money2(b.total)} with the card on file for ${esc(u.name)}.</p>
            <div class="choice on"><i class="bi bi-credit-card-2-front"></i><div><b>Visa ending 4242</b><span>Demo card · no real payment is taken</span></div></div>
            <div class="row"><button class="btn btn-gold btn-lg" id="cpay"><i class="bi bi-lock"></i>Pay ${money2(b.total)}</button><button class="btn btn-ghost btn-lg" id="ccancel">Cancel</button></div></div>`);
          m.el.querySelector("#ccancel").onclick = m.close;
          m.el.querySelector("#cpay").onclick = e => { e.currentTarget.innerHTML = UI.spinner("Processing"); setTimeout(() => Promise.resolve(Store.payBill(u.id)).then(() => { m.close(); UI.toast("Payment received. Thank you!", "ok"); window.App.route(); }, ex => { m.close(); UI.toast(esc(ex.message), "bad"); }), 900); };
        };
        root.querySelector("#dl").onclick = () => {
          const rows = [...b.roomLines, ...b.foodLines, ...b.adjLines].map(l => `<tr><td>${esc(l.label)}<br><small>${esc(l.detail)}</small></td><td>${l.date}</td><td style="text-align:right">${money2(l.amount)}</td></tr>`).join("");
          const html = `<!doctype html><meta charset="utf-8"><title>Stay&Dine invoice</title><body style="font-family:Inter,Arial;padding:40px;color:#142235"><h1 style="color:#1E3A5F">Stay&amp;Dine — Invoice</h1><p>${esc(u.name)} · ${esc(u.email)}<br>${new Date().toLocaleDateString()}</p><table style="width:100%;border-collapse:collapse" border="1" cellpadding="8"><tr><th align="left">Item</th><th>Date</th><th align="right">Amount</th></tr>${rows}</table><p style="text-align:right">Service ${money2(b.service)}<br>Taxes ${money2(b.tax)}<br><b>Total ${money2(b.total)}</b></p></body>`;
          try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = `StayDine-invoice-${u.id}.html`; document.body.appendChild(a); a.click(); a.remove(); UI.toast("Invoice downloaded", "ok"); }
          catch (e) { UI.toast("Downloads aren't available in this preview", "bad"); }
        };
      } };
  };

  // ======================= PROFILE =======================
  P.profile = ({ tab = "overview" }) => {
    const u = Store.user();
    const tabs = [["overview", "bi-person-circle", "Overview"], ["bookings", "bi-calendar3", "My bookings"], ["orders", "bi-receipt", "My orders"], ["reservations", "bi-calendar-event", "Table reservations"], ["favorites", "bi-heart", "Favourites"]];
    const bookings = Store.myBookings(u.id), orders = Store.myOrders(u.id), res = Store.myReservations(u.id), stay = Store.activeStay(u.id), bill = Store.bill(u.id);
    const bookingRow = b => { const r = Store.room(b.roomId), n = U().nights(b.checkIn, b.checkOut); return `<div class="list-item"><img src="${r.img}" alt=""><div><b>${esc(r.name)}</b> <span class="subtle">· Room ${b.roomNo}</span><div class="subtle">${UI.date(b.checkIn)} – ${UI.date(b.checkOut)} · ${n} night${n > 1 ? "s" : ""} · ${b.id}</div></div>
      <div class="right">${UI.statusBadge(b.status)}<span class="num" style="font-weight:600">${money2(b.rate * n)}</span>${b.status === "Confirmed" ? `<button class="btn btn-danger btn-sm" data-cancel="${b.id}"><i class="bi bi-x-circle"></i>Cancel</button>` : ""}</div></div>`; };
    const orderRow = o => { const d = Store.dish(o.items[0].id); return `<div class="list-item"><img src="${d.img}" alt=""><div><b>${o.items.map(it => `${it.qty}× ${esc(Store.dish(it.id).name)}`).join(", ")}</b><div class="subtle">${o.mode}${o.roomNo ? " · Room " + o.roomNo : ""} · ${UI.date(o.created)} ${UI.time(o.created)} · ${o.id}</div></div>
      <div class="right">${UI.statusBadge(o.status)}<span class="num" style="font-weight:600">${money2(Store.orderTotal(o))}</span>${o.chargeToRoom ? `<span class="subtle">Charged to room</span>` : ""}</div></div>`; };
    const body = {
      overview: `<div class="stack" style="gap:20px">
        ${stay ? `<div class="panel" style="display:grid;grid-template-columns:120px 1fr;gap:20px;align-items:center"><img src="${Store.room(stay.roomId).img}" alt="" style="width:120px;height:96px;object-fit:cover;border-radius:12px">
          <div class="stack" style="gap:8px"><span class="eyebrow">${stay.status === "Checked in" ? "Current stay" : "Upcoming stay"}</span><h3>${esc(Store.room(stay.roomId).name)} · Room ${stay.roomNo}</h3><span class="muted">${UI.date(stay.checkIn)} – ${UI.date(stay.checkOut)}</span>
          <div class="row"><a class="btn btn-primary btn-sm" href="#/restaurant"><i class="bi bi-cup-hot"></i>Order to room</a><a class="btn btn-ghost btn-sm" href="#/bill"><i class="bi bi-wallet2"></i>Bill: ${money2(bill.total)}</a></div></div></div>`
        : `<div class="note"><i class="bi bi-info-circle"></i><span>No current stay. <a href="#/rooms" style="font-weight:600">Book a room</a> to unlock room service charged to your room.</span></div>`}
        <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat" style="box-shadow:none;border:1px solid var(--line)"><span class="k"><i class="bi bi-calendar3"></i>Bookings</span><span class="v">${bookings.length}</span></div>
          <div class="stat" style="box-shadow:none;border:1px solid var(--line)"><span class="k"><i class="bi bi-receipt"></i>Orders</span><span class="v">${orders.length}</span></div>
          <div class="stat" style="box-shadow:none;border:1px solid var(--line)"><span class="k"><i class="bi bi-wallet2"></i>Balance due</span><span class="v">${money2(bill.total)}</span></div></div>
        <div class="panel stack"><h2>Account details</h2><div class="sum"><div><span class="muted">Name</span><span>${esc(u.name)}</span></div><div><span class="muted">Email</span><span>${esc(u.email)}</span></div><div><span class="muted">Member since</span><span>${u.joined ? UI.date(u.joined, { month: "long", year: "numeric" }) : "—"}</span></div></div></div></div>`,
      bookings: `<div class="panel"><h2>My bookings</h2>${bookings.map(bookingRow).join("") || `<div class="empty"><span class="ico"><i class="bi bi-calendar3"></i></span>No bookings yet.<a class="btn btn-primary" href="#/rooms">Find a room</a></div>`}</div>`,
      orders: `<div class="panel"><h2>My orders</h2>${orders.map(orderRow).join("") || `<div class="empty"><span class="ico"><i class="bi bi-receipt"></i></span>No orders yet.<a class="btn btn-primary" href="#/restaurant">Browse the menu</a></div>`}</div>`,
      reservations: `<div class="panel"><h2>Table reservations</h2>${res.map(r => `<div class="list-item"><img src="assets/img/resto.jpg" alt=""><div><b>Table for ${r.people}</b><div class="subtle">${UI.date(r.date)} at ${r.time} · ${r.id}${r.notes ? " · " + esc(r.notes) : ""}</div></div><div class="right">${UI.statusBadge(r.status)}</div></div>`).join("") || `<div class="empty"><span class="ico"><i class="bi bi-calendar-event"></i></span>No reservations yet.<a class="btn btn-primary" href="#/reserve">Reserve a table</a></div>`}</div>`,
      favorites: `<div class="panel"><h2>Favourite dishes</h2><div class="dish-grid" style="margin-top:16px">${Store.favorites().map(id => window.Menu.dishCard(Store.dish(id))).join("") || `<div class="empty" style="grid-column:1/-1"><span class="ico"><i class="bi bi-heart"></i></span>Tap the heart on any dish to save it here.</div>`}</div></div>`
    }[tab] || "";
    return { title: "My profile · Stay&Dine", html: `
      <header class="page-head"><div class="wrap"><div><h1>Hello, ${esc(u.name.split(" ")[0])}</h1><p>Your stays, orders and reservations, all on one account.</p></div>
        <button class="btn btn-ghost" id="plogout"><i class="bi bi-box-arrow-right"></i>Log out</button></div></header>
      <section class="section-sm"><div class="wrap profile-grid">
        <nav class="side-nav">${tabs.map(([k, i, l]) => `<a href="#/profile${k === "overview" ? "" : "/" + k}" class="${tab === k ? "on" : ""}"><i class="bi ${i}"></i>${l}</a>`).join("")}<a href="#/bill"><i class="bi bi-wallet2"></i>My bill</a></nav>
        <div style="min-width:0">${body}</div></div></section>`,
      mount(root) {
        root.querySelector("#plogout").onclick = () => { Store.logout(); UI.renderNav(); UI.toast("You've been logged out"); UI.go("/"); };
        root.querySelectorAll("[data-cancel]").forEach(b => b.onclick = () => {
          const m = UI.modal(`<div class="stack"><h2>Cancel this booking?</h2><p class="muted">${b.dataset.cancel} will be cancelled and removed from your bill. This can't be undone.</p><div class="row"><button class="btn btn-danger" id="yes"><i class="bi bi-x-circle"></i>Cancel booking</button><button class="btn btn-ghost" id="no">Keep it</button></div></div>`);
          m.el.querySelector("#no").onclick = m.close; m.el.querySelector("#yes").onclick = () => Promise.resolve(Store.cancelBooking(b.dataset.cancel)).then(() => { m.close(); UI.toast("Booking cancelled"); window.App.route(); }, ex => { m.close(); UI.toast(esc(ex.message), "bad"); });
        });
        if (tab === "favorites") window.Menu.bindDishes(root);
      } };
  };

  P.notFound = () => ({ title: "Not found · Stay&Dine", html: `<section class="section"><div class="wrap empty"><span class="ico"><i class="bi bi-signpost-split"></i></span><h2>We couldn't find that page</h2><p class="muted">It may have moved, or the link is incomplete.</p><a class="btn btn-primary" href="#/">Back to home</a></div></section>` });
})();
