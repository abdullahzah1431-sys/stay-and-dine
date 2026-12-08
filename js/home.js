/* Stay&Dine — long-form, fully animated home page, plus extra sections for Rooms and Restaurant.
   Layout and motion language follow the Stratum reference: masked headlines, clip-reveal imagery,
   pinned sideways scrolling, a zoom-through, sticky stacked cards and scroll-scrubbed text. */
(function () {
  const { ROOMS, DISHES, HOTEL, AMENITIES } = window.SD_DATA;
  const { esc, money } = UI;
  const L = Motion.L, U = () => Store.util;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const IMG = n => `assets/img/${n}.jpg`;

  const DAY = [
    { t: "07:00", h: "Breakfast on the terrace", d: "Fresh pastries, eggs any way and our signature latte from 7:00 to 10:30. Order it to your room if the bed wins.", img: "dish_latte", go: "#/restaurant", cta: "See breakfast" },
    { t: "10:00", h: "First swim of the day", d: "The courtyard pool opens at seven and stays quiet all morning. Towels, shade and iced water are waiting.", img: "pool", go: "#/rooms", cta: "Rooms by the pool" },
    { t: "13:00", h: "A light lunch", d: "Burrata with heirloom tomatoes, a grain bowl or prawns off the grill. Charged to your room with one tap.", img: "dish_burrata", go: "#/restaurant", cta: "Lunch menu" },
    { t: "16:30", h: "Back to the room", d: "Late check-out until 2:00 PM is usually possible. Ask the concierge and it is noted on your booking.", img: "room_ocean_king", go: "#/assistant", cta: "Ask the concierge" },
    { t: "19:30", h: "Dinner at the Kitchen", d: "Ribeye from the grill, truffle tagliatelle and a short, good wine list. Tables fill up after eight.", img: "resto", go: "#/reserve", cta: "Reserve a table" },
    { t: "21:30", h: "Something sweet", d: "The chocolate lava cake takes twelve minutes. It is worth every one of them.", img: "dish_lava_cake", go: "#/restaurant", cta: "Desserts" },
    { t: "23:45", h: "Midnight room service", d: "The kitchen never really closes. Order to your room and it lands on the same bill as your stay.", img: "dish_burger", go: "#/restaurant", cta: "Order to my room" }
  ];
  const FLOW = [
    { k: "Book your room", d: "Pick dates and a room. Every rate is checked daily by our pricing model, and the reasons are shown next to the price.", img: "room_ocean_king", meta: [["Rooms", "6 types"], ["From", "$149"], ["Login", "Only to confirm"]] },
    { k: "Order to your room", d: "Choose Room Service at checkout. We find your room from your booking and put the charge straight on your stay.", img: "dish_steak", meta: [["Kitchen", "7 AM – 11 PM"], ["Room service", "24 hours"], ["Delivery", "25 – 35 min"]] },
    { k: "Ask the concierge", d: "“Two lattes to my room” or “a table for four at eight” both work. The AI assistant acts on your account, not only answers.", img: "hero", meta: [["Replies", "Instantly"], ["Handles", "Rooms, food, bill"], ["Voice", "Supported"]] },
    { k: "Pay one bill", d: "Room nights, restaurant orders, service and taxes, together on one page. Settle it in one payment when you check out.", img: "room_signature_suite", meta: [["Bill", "Room + kitchen"], ["Invoice", "Download"], ["Checkout", "11:00 AM"]] }
  ];
  const PLACES = [
    { n: "Courtyard pool", h: "7:00 AM – 9:00 PM", d: "Heated, with cabanas", img: "pool" },
    { n: "Stay&Dine Kitchen", h: "7:00 AM – 11:00 PM", d: "Open grill, 64 covers", img: "resto" },
    { n: "Lobby lounge", h: "Open all day", d: "Coffee by day, cocktails at night", img: "hero" },
    { n: "Ocean-view rooms", h: "Floors 7 – 12", d: "Floor-to-ceiling glass", img: "room_ocean_king" },
    { n: "Signature Suite terrace", h: "On request", d: "Private dining for up to 8", img: "room_signature_suite" }
  ];
  const FAQ = [
    ["What time are check-in and check-out?", `Check-in is from ${HOTEL.checkIn} and check-out is by ${HOTEL.checkOut}. Early check-in and late check-out until 2:00 PM depend on availability. Ask the concierge and it is noted on your booking.`],
    ["Do I need an account to look around?", "No. You can browse rooms, the menu and reviews, and chat with the assistant without logging in. We only ask you to log in when you confirm a booking, place an order, reserve a table or post a review."],
    ["How does ordering to my room work?", "Add dishes to your cart and choose Room Service at checkout. If you have a stay with us, we fill in your room number and add the order to your room bill automatically."],
    ["Can I cancel a booking?", "Yes. Bookings can be cancelled free of charge up to 48 hours before check-in from My bookings. Within 48 hours, the first night is charged."],
    ["Is parking available?", "Valet parking is $35 per night. Airport transfers from Miami International take about 25 minutes and cost $65 each way."],
    ["How do I pay?", "Everything goes on one bill: room nights, restaurant orders, service and taxes. Pay it from My Bill when you are ready, and download an invoice."]
  ];

  const faqHtml = (list, id) => `<div class="hf">${list.map((f, k) => `<div class="hf-it"><button type="button" aria-expanded="${k === 0}" aria-controls="${id}${k}"><span>${esc(f[0])}</span><span class="pm" aria-hidden="true"></span></button>
    <div class="hf-a${k === 0 ? " open" : ""}" id="${id}${k}" role="region"><div><p>${esc(f[1])}</p></div></div></div>`).join("")}</div>`;
  const bindFaq = root => $$(".hf button", root).forEach(b => b.onclick = () => {
    const o = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", o); $("#" + b.getAttribute("aria-controls"), root).classList.toggle("open", o);
    setTimeout(() => window.ScrollTrigger && ScrollTrigger.refresh(), 700);
  });
  const sh = (code, label, right) => `<div class="shd"><span>${code}<i class="dash"></i>${label}</span><span>${right}</span></div>`;

  // ======================================================================= HOME
  const origHome = Pages.home;
  Pages.home = () => {
    const base = origHome();
    const positive = Store.db.reviews.filter(r => r.stars >= 4).slice(0, 5);
    const minPrice = Math.min(...ROOMS.map(r => Store.roomPrice(r)));
    const d = Store.db.draft || {}, t0 = U().today(), dd = { a: U().iso(U().addDays(t0, 1)), b: U().iso(U().addDays(t0, 3)) };
    const html = `
    <section class="hero h2o" data-hero>
      <div class="hero-img"><div class="hero-par"><img src="${IMG("pool")}" alt="The Stay&Dine pool courtyard at night"></div></div>
      <div class="hero-grid" aria-hidden="true">${"<i></i>".repeat(6)}</div>
      <div class="hero-light" aria-hidden="true"></div>
      <div class="wrap">
        <div class="hero-top" aria-hidden="true"><span>25.7907° N · 80.1300° W</span><span>Ocean Drive · Miami Beach</span></div>
        <h1 class="hero-title">${L("Stay. Dine.")}${L("*Powered by AI.*")}</h1>
        <p class="lead" data-hfade>Book your room, order dinner to it, and settle one bill. Our AI concierge handles the details while you enjoy the stay.</p>
        <form class="searchbar" id="hsearch" aria-label="Search rooms" data-hfade>
          <div class="sb"><label for="h-in"><i class="bi bi-calendar-event"></i>Check-in</label><input id="h-in" type="date" value="${d.checkIn || dd.a}" min="${U().iso(t0)}"></div>
          <div class="sb"><label for="h-out"><i class="bi bi-calendar-event"></i>Check-out</label><input id="h-out" type="date" value="${d.checkOut || dd.b}"></div>
          <div class="sb"><label for="h-g"><i class="bi bi-people"></i>Guests</label><select id="h-g">${[1, 2, 3, 4].map(n => `<option ${+(d.guests || 2) === n ? "selected" : ""} value="${n}">${n} guest${n > 1 ? "s" : ""}</option>`).join("")}</select></div>
          <button class="btn btn-gold btn-lg" type="submit" data-magnetic><i class="bi bi-search"></i>Search rooms</button>
        </form>
        <div class="hero-foot" data-hfade><span class="scroll-cue"><span>Scroll</span><i></i></span><span>120 rooms &amp; suites</span><span>Kitchen open till 11</span><span>Room service 24h</span></div>
      </div>
    </section>

    <section class="mq" data-marquee aria-label="What we offer">
      <div class="mq-row"><div class="mq-track">${[0, 1].map(k => `<div class="mq-u"${k ? ' aria-hidden="true"' : ""}>${["Ocean Drive", "*Rooftop pool*", "Open kitchen", "*Room service 24h*", "One bill", "*AI concierge*"].map(w => `<span class="mq-w${w[0] === "*" ? " em" : ""}">${esc(w.replace(/\*/g, ""))}</span><span class="mq-s"><i class="bi bi-asterisk"></i></span>`).join("")}</div>`).join("")}</div></div>
      <div class="mq-row b"><div class="mq-track">${[0, 1].map(k => `<div class="mq-u"${k ? ' aria-hidden="true"' : ""}>${DISHES.slice(0, 10).map(x => `<span class="mq-w">${esc(x.name)}</span><span class="mq-s">·</span>`).join("")}</div>`).join("")}</div></div>
    </section>

    <section class="section"><div class="wrap">
      ${sh("01", "Two ways in", "Rooms · Kitchen")}
      <div class="intro2"><h2 class="big-h" data-lines>${L("A hotel and a kitchen,")}${L("*on one account.*")}</h2>
        <p class="lead-l" data-words>Stay&amp;Dine is a 120-room hotel on Ocean Drive with its own open kitchen. Book a room, eat at the table or in bed, and pay for all of it on a single bill. Our AI concierge keeps everything connected.</p></div>
      <div class="duo" style="margin-top:56px">
        <a class="duo-card" href="#/rooms" data-cursor="Explore"><img src="${IMG("room_ocean_king")}" alt=""><div class="in"><span class="mono-s">01 · Rooms</span><h3><i class="bi bi-door-open"></i>Book a Room</h3>
          <p>Six room types from ${money(minPrice)} a night, priced daily by our AI to give you a fair rate.</p><span class="btn btn-gold">Explore rooms <i class="bi bi-arrow-right"></i></span></div></a>
        <a class="duo-card" href="#/restaurant" data-cursor="Menu"><img src="${IMG("resto")}" alt=""><div class="in"><span class="mono-s">02 · Kitchen</span><h3><i class="bi bi-cup-hot"></i>Order Food</h3>
          <p>Dine in, take away, or have it brought to your room and added to your bill. Kitchen open ${HOTEL.restaurant}.</p><span class="btn btn-gold">See the menu <i class="bi bi-arrow-right"></i></span></div></a>
      </div></div></section>

    <section class="day" id="day"><div class="day-pin">
      <div class="wrap day-head">${sh("02", "A day at Stay&amp;Dine", "07:00 – 23:45")}
        <div class="day-top"><h2 class="big-h light" data-lines>${L("From first coffee")}${L("*to midnight snacks.*")}</h2>
          <div class="day-clock"><span class="day-time">07:00</span><span class="day-bar"><i></i></span><span class="day-hint">Scroll to move through the day →</span></div></div></div>
      <div class="day-track" data-lenis-prevent-touch>${DAY.map((x, i) => `<a class="day-card" href="${x.go}" data-cursor="${esc(x.cta)}">
          <div class="day-ph"><img src="${IMG(x.img)}" alt=""></div>
          <div class="day-meta"><span class="day-t">${x.t}</span><span class="day-n">${String(i + 1).padStart(2, "0")} / ${String(DAY.length).padStart(2, "0")}</span></div>
          <h3>${esc(x.h)}</h3><p>${esc(x.d)}</p><span class="ulink">${esc(x.cta)} <i class="bi bi-arrow-right"></i></span></a>`).join("")}
        <a class="day-end" href="#/rooms" data-cursor="Book"><span class="orb" data-magnetic>Book your day →</span></a></div>
    </div></section>

    <section class="section-sm"><div class="wrap">
      <div class="section-head"><div><div class="ai-head"><span class="ai-spark"><i class="bi bi-stars"></i></span><h2>Recommended for you</h2></div>
        <p class="muted">Picked by our recommendation model from the time of day${Store.user() ? ", your past orders and favourites" : " and what guests love this week"}.</p></div>
        <a class="btn btn-quiet" href="#/restaurant">Full menu <i class="bi bi-arrow-right"></i></a></div>
      <div class="rail" id="recs">${Array.from({ length: 4 }, () => `<div class="rec-card" style="min-height:300px;background:var(--surface);border:0"></div>`).join("")}</div>
    </div></section>

    <section class="section rooms-stack"><div class="wrap">
      ${sh("03", "Rooms &amp; suites", "06 types")}
      <div class="intro2"><h2 class="big-h" data-lines>${L("Six rooms,")}${L("*one standard.*")}</h2>
        <p class="lead-l" data-reveal>Every room has blackout curtains, a rain shower or deep tub, an espresso machine and fast Wi-Fi. The differences are space, view and how far you want to be from the pool.</p></div>
      <div class="stack">${ROOMS.map((r, i) => `<article class="stack-card m-noauto" style="--i:${i}">
          <a class="stack-ph" href="#/rooms/${r.id}" data-cursor="View"><img src="${r.img}" alt="${esc(r.name)}"></a>
          <div class="stack-bd"><div class="stack-top"><span class="mono-s">${String(i + 1).padStart(2, "0")} · ${r.type}</span><span class="rating"><i class="bi bi-star-fill"></i>${r.rating}</span></div>
            <h3>${esc(r.name)}</h3><p>${esc(r.desc)}</p>
            <dl class="stack-spec"><div><dt>Size</dt><dd>${r.size} m²</dd></div><div><dt>Bed</dt><dd>${r.bed}</dd></div><div><dt>Sleeps</dt><dd>${r.guests}</dd></div><div><dt>From</dt><dd>${money(Store.roomPrice(r))}</dd></div></dl>
            <div class="row"><a class="btn btn-primary" href="#/book/${r.id}" data-magnetic><i class="bi bi-calendar-check"></i>Book now</a><a class="btn btn-ghost" href="#/rooms/${r.id}"><i class="bi bi-eye"></i>Details</a></div></div>
        </article>`).join("")}</div></div></section>

    <section class="flow-sec" id="how"><div class="flow-pin"><div class="wrap">
      ${sh("04", "One stay, one bill", "4 steps")}
      <ol class="flow-steps">${FLOW.map((s, i) => `<li class="${i ? "" : "on cur"}" style="left:${i * 33.333}%"><span>${String(i + 1).padStart(2, "0")} ${s.k}</span></li>`).join("")}<span class="flow-fill"></span></ol>
      <div class="flow-body"><div class="flow-txt">${FLOW.map((s, i) => `<div class="flow-item${i ? "" : " on"}"><div class="flow-num">${L(String(i + 1).padStart(2, "0"))}</div><h3>${L(s.k)}</h3><p>${esc(s.d)}</p>
          <dl>${s.meta.map(m => `<div><dt>${m[0]}</dt><dd>${m[1]}</dd></div>`).join("")}</dl></div>`).join("")}</div>
        <div class="flow-media">${FLOW.map((s, i) => `<div class="flow-img${i ? "" : " on"}" style="z-index:${i ? 1 : 2}"><img src="${IMG(s.img)}" alt=""></div>`).join("")}<span class="flow-tag">Step 01 / 04</span></div></div>
      </div></div>
      <div class="flow-m wrap">${FLOW.map((s, i) => `<div class="flow-mi" data-reveal><span class="mono-s">${String(i + 1).padStart(2, "0")}</span><h3>${s.k}</h3><p class="muted">${esc(s.d)}</p><div class="flow-mph"><img src="${IMG(s.img)}" alt=""></div></div>`).join("")}</div>
    </section>

    <section class="zoom-sec"><div class="zoom-pin">
      <div class="zoom-words" aria-hidden="true"><span class="zl">Taste</span><span class="zr">closer.</span></div>
      <div class="zoom-win"><img src="${IMG("dish_tagliatelle")}" alt="Truffle tagliatelle, made fresh every morning"></div>
      <div class="zoom-cap"><span class="mono-s gold">Stay&amp;Dine Kitchen · Signature</span><h2>Fresh egg pasta every morning,<br><em>black truffle every night.</em></h2>
        <a class="btn btn-gold" href="#/restaurant" data-magnetic>Open the menu <i class="bi bi-arrow-right"></i></a></div>
      <span class="zoom-hint">Scroll</span></div></section>

    <section class="section nums-sec"><div class="wrap">
      ${sh("05", "In numbers", "Updated daily")}
      <div class="nums">${[[120, 0, "", "Rooms & suites", "Across 12 floors, from twins to the top-floor suite."], [4.8, 1, "", "Average guest rating", `From ${Store.db.reviews.length * 37} verified stays this year.`], [24, 0, "h", "Room service", "The kitchen sends food up at any hour."], [18, 0, "", "Signature dishes", "Seasonal plates from our open grill."]].map(n =>
        `<div data-reveal><div class="n"><span data-count="${n[0]}" data-dec="${n[1]}">${n[0]}</span><small>${n[2]}</small></div><p class="mono-s">${n[3]}</p><p class="muted">${n[4]}</p></div>`).join("")}</div>
    </div></section>

    <section class="section-sm" style="padding-bottom:72px"><div class="wrap">
      ${sh("06", "Powered by AI", "3 models on the guest side")}
      <div class="features">
      <div class="feature"><span class="ico"><i class="bi bi-chat-dots"></i></span><h3>AI Chatbot</h3><p class="muted">Books rooms, orders food, reserves tables and answers questions, any time of day.</p><a href="#/assistant" style="font-weight:600;font-size:.9rem">Open the assistant <i class="bi bi-arrow-right"></i></a></div>
      <div class="feature"><span class="ico"><i class="bi bi-graph-up-arrow"></i></span><h3>Smart Pricing</h3><p class="muted">Rates adjust to occupancy, season and day of the week, and we show you why.</p><a href="#/rooms" style="font-weight:600;font-size:.9rem">See today's rates <i class="bi bi-arrow-right"></i></a></div>
      <div class="feature"><span class="ico"><i class="bi bi-stars"></i></span><h3>Smart Recommendations</h3><p class="muted">Dishes and rooms suggested from your history, preferences and the time of day.</p><a href="#/restaurant" style="font-weight:600;font-size:.9rem">AI picks for you <i class="bi bi-arrow-right"></i></a></div>
    </div></div></section>

    ${positive.length ? `<section class="tst-sec"><div class="wrap">
      ${sh("07", "Guests say", `${String(positive.length).padStart(2, "0")} recent reviews`)}
      <div class="tst"><span class="tst-mark" aria-hidden="true">“</span>
        <div><blockquote class="tst-q" aria-live="polite">${esc(positive[0].text)}</blockquote>
          <div class="tst-by"><span class="who">${esc(positive[0].name)}</span><span class="stars-s">${UI.stars(positive[0].stars)}</span><span class="about">${positive[0].about}</span></div>
          <div class="tst-ctl"><span class="tst-count">01 / ${String(positive.length).padStart(2, "0")}</span><div class="tst-dots">${positive.map((_, i) => `<button type="button" aria-label="Review ${i + 1}" ${i ? "" : 'aria-current="true"'}><i></i></button>`).join("")}</div>
            <div class="row" style="gap:8px"><button class="rbtn" type="button" data-tp aria-label="Previous review"><i class="bi bi-arrow-left"></i></button><button class="rbtn fill" type="button" data-tn aria-label="Next review"><i class="bi bi-arrow-right"></i></button></div></div>
          <a class="ulink" href="#/reviews" style="margin-top:28px">Read all reviews <i class="bi bi-arrow-right"></i></a></div></div>
    </div></section>` : "" /* no reviews yet on a new database: leave the testimonials out */}

    <section class="section places"><div class="wrap">
      ${sh("08", "Around the hotel", "05 places")}
      <div class="intro2"><h2 class="big-h" data-lines>${L("Places to be,")}${L("*between meals.*")}</h2><p class="lead-l" data-reveal>Hover a place to see it. Everything is a short walk from your room, and most of it opens early.</p></div>
      <ul class="pl-list">${PLACES.map((p, i) => `<li class="rl-row" data-i="${i}"><span class="mono-s">${String(i + 1).padStart(2, "0")}</span><span class="t">${esc(p.n)}</span><span class="d">${esc(p.d)}</span><span class="h mono-s">${esc(p.h)}</span></li>`).join("")}</ul>
      <div class="hp" aria-hidden="true">${PLACES.map(p => `<div class="hpi"><img src="${IMG(p.img)}" alt=""></div>`).join("")}</div>
    </div></section>

    <section class="section-sm"><div class="wrap">
      <div class="connected">
        <div class="photo"><img src="${IMG("hero")}" alt="The Stay&Dine lobby lounge" data-par=".08"></div>
        <div><span class="eyebrow">Questions</span><h2 class="big-h" style="margin-top:10px" data-lines>${L("Before you")}${L("*arrive.*")}</h2>${faqHtml(FAQ, "hfq")}</div>
      </div></div></section>

    <section class="cta-big"><div class="cta-img"><img src="${IMG("room_signature_suite")}" alt=""></div><div class="cta-shade"></div><div class="cta-sweep" aria-hidden="true"></div>
      <div class="wrap">${sh("09", "Your stay", "Book direct")}
        <h2 class="cta-t" data-lines>${L("Your room is")}${L("*ready when*")}${L("you are.")}</h2>
        <a class="round" href="#/rooms" data-magnetic data-cursor="Book"><span>Book your<br>stay</span></a>
        <div class="cta-row"><span><i class="bi bi-telephone"></i> ${HOTEL.phone}</span><span><i class="bi bi-envelope"></i> ${HOTEL.email}</span><span><i class="bi bi-geo-alt"></i> ${HOTEL.address}</span></div></div></section>`;
    return { title: base.title, html, mount: base.mount };
  };

  // ---------------------------------------------------------------- home motion
  Motion.page(p => p === "/", (root, o) => {
    bindFaq(root); testimonials(root, o); hoverList(root, $(".places", root));
    if (!Motion.on) return;
    hero(root); day(root); stack(root); flow(root); zoom(root);
    const cta = $(".cta-big", root);
    if (cta) {
      gsap.fromTo($(".cta-img", cta), { scale: 1.18 }, { scale: 1, ease: "none", scrollTrigger: { trigger: cta, start: "top bottom", end: "bottom bottom", scrub: true } });
      gsap.fromTo($(".cta-sweep", cta), { xPercent: 0 }, { xPercent: 620, duration: 6.5, ease: "power1.inOut", repeat: -1, repeatDelay: 2.5 });
    }
    const intro = $$(".duo-card", root);
    intro.forEach(c => { const im = $("img", c); gsap.fromTo(im, { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: c, start: "top bottom", end: "bottom top", scrub: true } }); });
  });

  function hero(root) {
    const h = $("[data-hero]", root); if (!h) return;
    const par = $(".hero-par", h), img = $("img", par), lis = $$(".hero-title .li", h), fades = $$("[data-hfade], .hero-top", h);
    gsap.set(lis, { yPercent: 120 }); gsap.set(fades, { opacity: 0, y: 24 });
    const tl = gsap.timeline({ paused: true });
    tl.from(par, { scale: 1.25, duration: 2.6, ease: "expo.out" }, 0)
      .from($$(".hero-grid i", h), { scaleY: 0, transformOrigin: "50% 0%", duration: 1.8, stagger: .05, ease: "expo.inOut" }, 0)
      .to(lis, { yPercent: 0, duration: 1.4, stagger: .14, ease: "expo.out" }, .15)
      .to(fades, { opacity: 1, y: 0, duration: 1.1, stagger: .08, ease: "power4.out" }, .55);
    Motion.after(() => tl.play());
    gsap.fromTo(img, { scale: 1.08 }, { scale: 1, xPercent: -1.5, duration: 22, ease: "sine.inOut", repeat: -1, yoyo: true });
    const st = end => ({ trigger: h, start: "top top", end: end || "bottom top", scrub: true });
    gsap.to($(".hero-img", h), { yPercent: 18, scale: 1.1, ease: "none", scrollTrigger: st() });
    $$(".hero-title .ln", h).forEach((l, i) => gsap.to(l, { x: () => (i ? 1 : -1) * innerWidth * .04, y: () => -(i + 1) * innerHeight * .05, ease: "none", scrollTrigger: st() }));
    gsap.to($$(".hero-foot, .hero-top", h), { opacity: 0, y: -24, ease: "none", scrollTrigger: st("40% top") });
    if (Motion.FINE) {
      const light = $(".hero-light", h), mx = gsap.quickTo(par, "x", { duration: 1.2, ease: "power3" }), my = gsap.quickTo(par, "y", { duration: 1.2, ease: "power3" });
      const lx = gsap.quickTo(light, "x", { duration: .9, ease: "power3" }), ly = gsap.quickTo(light, "y", { duration: .9, ease: "power3" });
      h.addEventListener("pointermove", e => { const b = h.getBoundingClientRect(), nx = (e.clientX - b.left) / b.width - .5, ny = (e.clientY - b.top) / b.height - .5; mx(-nx * 30); my(-ny * 20); lx(e.clientX - b.left); ly(e.clientY - b.top); light.style.opacity = 1; });
      h.addEventListener("pointerleave", () => { mx(0); my(0); light.style.opacity = 0; });
    }
  }

  function day(root) {
    const sec = $(".day", root); if (!sec) return;
    const track = $(".day-track", sec), cards = $$(".day-card", sec), time = $(".day-time", sec), bar = $(".day-bar i", sec);
    const toMin = t => { const [a, b] = t.split(":").map(Number); return a * 60 + b; }, T = DAY.map(x => toMin(x.t));
    const setT = p => { const f = p * (T.length - 1), i = Math.min(T.length - 2, Math.floor(f)), m = Math.round(T[i] + (T[i + 1] - T[i]) * (f - i)); time.textContent = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; bar.style.transform = `scaleX(${p})`; };
    if (Motion.pinMode()) {
      const dist = () => Math.max(0, track.scrollWidth - innerWidth);
      const tw = gsap.to(track, { x: () => -dist(), ease: "none", scrollTrigger: { trigger: $(".day-pin", sec), start: "top top", end: () => "+=" + dist(), pin: true, scrub: 1, anticipatePin: 1, invalidateOnRefresh: true, onUpdate: s => setT(s.progress) } });
      cards.forEach((c, k) => {
        const ph = $(".day-ph", c), im = $("img", ph);
        if (k > 1) gsap.fromTo(ph, { clipPath: "inset(12% 10% 12% 10%)", scale: .9 }, { clipPath: "inset(0% 0% 0% 0%)", scale: 1, ease: "none", scrollTrigger: { trigger: c, containerAnimation: tw, start: "left 100%", end: "left 55%", scrub: true } });
        gsap.fromTo(im, { xPercent: -6 }, { xPercent: 6, ease: "none", scrollTrigger: { trigger: c, containerAnimation: tw, start: "left right", end: "right left", scrub: true } });
      });
    } else {
      track.addEventListener("scroll", () => { const m = track.scrollWidth - track.clientWidth; setT(m > 0 ? track.scrollLeft / m : 0); }, { passive: true });
      $(".day-hint", sec).textContent = "Swipe →";
    }
  }

  function stack(root) {
    const cards = $$(".stack-card", root); if (!cards.length) return;
    const pin = Motion.pinMode();
    cards.forEach((c, i) => {
      if (!pin) gsap.from(c, { y: 80, opacity: 0, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: c, start: "top 92%", once: true } });
      const nx = cards[i + 1]; if (!nx || !pin) return;
      gsap.fromTo(c, { scale: 1, filter: "brightness(1)" }, { scale: .94, filter: "brightness(0.86)", ease: "none", scrollTrigger: { trigger: nx, start: "top bottom", end: "top 30%", scrub: true } });
      gsap.fromTo($(".stack-ph img", c), { scale: 1.15 }, { scale: 1, ease: "none", scrollTrigger: { trigger: c, start: "top bottom", end: "top 20%", scrub: true } });
    });
  }

  function flow(root) {
    const sec = $(".flow-sec", root); if (!sec || !Motion.pinMode()) return;
    const items = $$(".flow-item", sec), imgs = $$(".flow-img", sec), steps = $$(".flow-steps li", sec), fill = $(".flow-fill", sec), tag = $(".flow-tag", sec);
    let cur = 0, z = 3;
    const show = i => {
      if (i === cur) return; const dir = i > cur ? 1 : -1, old = items[cur], nw = items[i];
      steps.forEach((s, k) => { s.classList.toggle("on", k <= i); s.classList.toggle("cur", k === i); });
      tag.textContent = `Step ${String(i + 1).padStart(2, "0")} / 04`;
      gsap.to($$(".li", old), { yPercent: -115 * dir, duration: .5, stagger: .04, ease: "power3.in" });
      gsap.to($$("p, dl", old), { opacity: 0, y: -16 * dir, duration: .35, onComplete: () => { if (items[cur] !== old) old.classList.remove("on"); } });
      items.forEach(it => { if (it !== old && it !== nw) it.classList.remove("on"); });
      nw.classList.add("on");
      gsap.fromTo($$(".li", nw), { yPercent: 115 * dir }, { yPercent: 0, duration: 1.1, stagger: .07, ease: "expo.out", delay: .25 });
      gsap.fromTo($$("p, dl", nw), { opacity: 0, y: 18 * dir }, { opacity: 1, y: 0, duration: .9, stagger: .06, ease: "power4.out", delay: .4 });
      const im = imgs[i]; im.style.zIndex = ++z;
      gsap.fromTo(im, { clipPath: dir > 0 ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.2, ease: "expo.inOut", overwrite: true });
      gsap.fromTo($("img", im), { scale: 1.3 }, { scale: 1, duration: 1.8, ease: "expo.out", overwrite: true });
      cur = i;
    };
    gsap.fromTo(fill, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: $(".flow-pin", sec), start: "top top", end: () => "+=" + innerHeight * 3, pin: true, scrub: true, anticipatePin: 1, invalidateOnRefresh: true,
      onUpdate: s => show(Math.min(3, Math.floor(s.progress * 4 * .9999))) } });
  }

  function zoom(root) {
    const sec = $(".zoom-sec", root); if (!sec) return;
    const win = $(".zoom-win", sec), img = $("img", win), pin = Motion.pinMode();
    const tl = gsap.timeline({ scrollTrigger: { trigger: $(".zoom-pin", sec), start: pin ? "top top" : "top 70%", end: pin ? () => "+=" + innerHeight * 2 : "bottom 20%", pin, scrub: pin ? 1 : .6, anticipatePin: 1, invalidateOnRefresh: true } });
    tl.fromTo(win, { width: () => Math.min(innerWidth * .3, 420), height: () => Math.min(innerHeight * .36, 300), borderRadius: 200 }, { width: () => innerWidth, height: () => innerHeight, borderRadius: 0, ease: "power2.inOut", duration: 1 }, 0)
      .fromTo(img, { scale: 1.5 }, { scale: 1, ease: "none", duration: 1.2 }, 0)
      .to($(".zl", sec), { xPercent: -140, opacity: 0, ease: "power2.in", duration: .7 }, 0)
      .to($(".zr", sec), { xPercent: 140, opacity: 0, ease: "power2.in", duration: .7 }, 0)
      .to($(".zoom-hint", sec), { opacity: 0, duration: .2 }, 0)
      .fromTo($(".zoom-cap", sec), { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .35 }, .85)
      .to({}, { duration: .3 });
  }

  function testimonials(root) {
    const sec = $(".tst-sec", root); if (!sec) return;
    const list = Store.db.reviews.filter(r => r.stars >= 4).slice(0, 5);
    const q = $(".tst-q", sec), who = $(".who", sec), st = $(".stars-s", sec), ab = $(".about", sec), cnt = $(".tst-count", sec), dots = $$(".tst-dots button", sec);
    let i = 0, timer = null;
    const render = (k, dir = 1) => {
      i = k; const r = list[i];
      const swap = () => { q.textContent = r.text; who.textContent = r.name; st.textContent = UI.stars(r.stars); ab.textContent = r.about; cnt.textContent = `${String(i + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`; dots.forEach((d, n) => d.toggleAttribute("aria-current", n === i)); };
      if (!Motion.on) return swap();
      gsap.to([q, $(".tst-by", sec)], { opacity: 0, x: -30 * dir, duration: .35, ease: "power2.in", onComplete: () => {
        swap(); q.innerHTML = r.text.split(" ").map(w => `<span class="w">${esc(w)}</span>`).join(" ");
        gsap.set([q, $(".tst-by", sec)], { opacity: 1, x: 0 });
        gsap.from($$(".w", q), { opacity: 0, y: 18, duration: .7, stagger: .02, ease: "power3.out" });
        gsap.from($(".tst-by", sec), { opacity: 0, y: 12, duration: .6, delay: .3 });
      } });
      gsap.fromTo($$(".tst-dots i", sec)[i], { scaleX: 0 }, { scaleX: 1, duration: 7, ease: "none" });
    };
    const auto = () => { clearInterval(timer); timer = setInterval(() => { if (!document.body.contains(sec)) return clearInterval(timer); render((i + 1) % list.length); }, 7000); };
    $("[data-tn]", sec).onclick = () => { render((i + 1) % list.length, 1); auto(); };
    $("[data-tp]", sec).onclick = () => { render((i - 1 + list.length) % list.length, -1); auto(); };
    dots.forEach((d, k) => d.onclick = () => { render(k, k > i ? 1 : -1); auto(); });
    if (Motion.on) gsap.fromTo($$(".tst-dots i", sec)[0], { scaleX: 0 }, { scaleX: 1, duration: 7, ease: "none" });
    auto();
  }

  function hoverList(root, sec) {
    if (!sec) return;
    const hp = $(".hp", sec), hpis = $$(".hpi", hp), rows = $$(".rl-row", sec), list = $(".pl-list", sec);
    if (!(Motion.on && Motion.FINE) || !hp) return;
    gsap.set(hp, { xPercent: -50, yPercent: -50, scale: .85 });
    const xTo = gsap.quickTo(hp, "x", { duration: .7, ease: "power3" }), yTo = gsap.quickTo(hp, "y", { duration: .7, ease: "power3" }), rTo = gsap.quickTo(hp, "rotation", { duration: .9, ease: "power3" }); let lx = 0;
    list.addEventListener("pointermove", e => { xTo(e.clientX); yTo(e.clientY); rTo(Math.max(-8, Math.min(8, (e.clientX - lx) * .4))); lx = e.clientX; });
    rows.forEach(r => r.addEventListener("pointerenter", () => { hpis.forEach((h, n) => h.classList.toggle("on", n === +r.dataset.i)); gsap.to(hp, { autoAlpha: 1, scale: 1, duration: .5, ease: "power3.out" }); }));
    list.addEventListener("pointerleave", () => gsap.to(hp, { autoAlpha: 0, scale: .85, duration: .4 }));
  }

  // ======================================================================= ROOMS: extra sections
  const origRooms = Pages.rooms;
  Pages.rooms = () => {
    const v = origRooms();
    const every = ["wifi", "ac", "tv", "coffee", "minibar", "rain"];
    v.html = v.html.replace(`<header class="page-head">`, `<header class="page-head page-hero"><div class="page-hero-img"><img src="${IMG("room_deluxe_king")}" alt=""></div>`) + `
      <section class="section"><div class="wrap">${sh("R-02", "In every room", "Standard, not extra")}
        <div class="intro2"><h2 class="big-h" data-lines>${L("Small things,")}${L("*done properly.*")}</h2><p class="lead-l" data-words>Whichever room you choose, the bed is made with cotton sateen, the shower runs hot in seconds and the coffee is real espresso. The Wi-Fi is fast enough for video calls from every corner.</p></div>
        <div class="every">${every.map(a => `<div class="gl-item"><i class="bi ${AMENITIES[a][0]}"></i><b>${AMENITIES[a][1]}</b></div>`).join("")}</div></div></section>
      <section class="section-sm" style="padding-bottom:80px"><div class="wrap">${sh("R-03", "Good to know", "Policies")}
        <div class="connected"><div class="photo"><img src="${IMG("room_heritage")}" alt="" data-par=".08"></div><div>${faqHtml([
          ["Check-in and check-out", `Check-in from ${HOTEL.checkIn}, check-out by ${HOTEL.checkOut}. Late check-out until 2:00 PM is usually possible for $40.`],
          ["Cancellation", "Free cancellation up to 48 hours before check-in. Within 48 hours, the first night is charged."],
          ["Children and extra beds", "Children under 6 stay free in existing beds. Cribs are free; rollaway beds are $45 a night in suites."],
          ["Pricing", "Rates are set daily by our pricing model from occupancy, season and demand. The price you see when you confirm is the price you pay."]], "rpq")}</div></div></div></section>`;
    return v;
  };
  Motion.page(p => p === "/rooms", root => bindFaq(root));

  // ======================================================================= RESTAURANT: extra sections
  const origResto = Menu.restaurant;
  Menu.restaurant = () => {
    const v = origResto();
    const hrs = [["Breakfast", "7:00 – 10:30 AM", "Pastries, eggs, fruit, coffee"], ["Lunch", "12:00 – 3:00 PM", "Starters, bowls, grill"], ["Dinner", "6:00 – 11:00 PM", "Full menu, wine list"], ["Room service", "24 hours", "Selected menu after 11 PM"]];
    const extra = `
      <section class="section"><div class="wrap">${sh("K-02", "From our kitchen", "Open grill")}
        <div class="connected"><div><h2 class="big-h" data-lines>${L("Cooked over fire,")}${L("*served with care.*")}</h2>
          <p class="lead-l" data-words style="margin-top:24px">Our kitchen is built around a wood-fired grill and a pasta bench. Pasta is rolled every morning, bread is baked twice a day, and fish arrives from the Keys before nine.</p>
          <div class="hours">${hrs.map(h => `<div class="rl-row"><b>${h[0]}</b><span class="mono-s">${h[1]}</span><span class="muted">${h[2]}</span></div>`).join("")}</div></div>
          <div class="photo"><img src="${IMG("dish_steak")}" alt="Grilled ribeye from the open grill" data-par=".08"></div></div></div></section>`;
    v.html = v.html.replace(`<div class="menu-bar">`, extra + `<div class="menu-bar">`);
    return v;
  };
})();
