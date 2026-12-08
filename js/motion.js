/* Stay&Dine — motion system (GSAP + ScrollTrigger + Lenis).
   Loader, page wipes, smooth scroll, custom cursor, magnetic buttons, masked headline lines,
   clip-reveal images, parallax, scroll-scrubbed words, counters and marquees.
   Every effect switches off for reduced motion, and the app works without it. */
(function () {
  const HAS = !!(window.gsap && window.ScrollTrigger);
  const RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FINE = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  const M = window.Motion = { HAS, RM, FINE, on: HAS && !RM, lenis: null, ctx: null, hooks: [] };
  if (HAS) gsap.registerPlugin(ScrollTrigger);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** Masked line for headlines: L("Stay. *Dine.*") → italic/gold accent for *…* */
  M.L = (t, cls = "") => `<span class="ln"><span class="li ${cls}">${esc(t).replace(/\*([^*]+)\*/g, "<em>$1</em>")}</span></span>`;
  M.pinMode = () => M.on && innerWidth >= 1024 && innerHeight >= 560;
  /** Register page-specific motion: Motion.page(path => bool, (root) => {}) */
  M.page = (test, fn) => M.hooks.push([test, fn]);
  /* gate: intro animations wait until the loader or page wipe has cleared */
  let gateOpen = () => { }; M.gateP = Promise.resolve();
  M.newGate = () => { M.gateP = new Promise(r => gateOpen = r); };
  M.open = () => gateOpen();
  M.after = fn => { const c = M.ctx; M.gateP.then(() => { if (c && c !== M.ctx) return; if (c) c.add(fn); else fn(); }); };

  // ---------------------------------------------------------------- chrome
  function chrome() {
    const add = h => { const d = document.createElement("div"); d.innerHTML = h; const el = d.firstElementChild; document.body.appendChild(el); return el; };
    M.prog = add(`<div class="m-progress" aria-hidden="true"><i></i></div>`);
    M.wipe = add(`<div class="m-wipe" aria-hidden="true"><div class="m-wipe-in"><span class="m-mark"><i></i><i></i><i></i></span><span class="m-wipe-label">Stay&amp;Dine</span></div></div>`);
    if (FINE && M.on) {
      M.cur = add(`<div class="m-cursor" aria-hidden="true"><div class="m-ring"><span class="m-label"></span></div><div class="m-dot"></div></div>`);
      document.documentElement.classList.add("has-cursor");
      const dot = $(".m-dot", M.cur), ring = $(".m-ring", M.cur), lab = $(".m-label", M.cur);
      const dx = gsap.quickTo(dot, "x", { duration: .08, ease: "power3" }), dy = gsap.quickTo(dot, "y", { duration: .08, ease: "power3" });
      const rx = gsap.quickTo(ring, "x", { duration: .45, ease: "power3" }), ry = gsap.quickTo(ring, "y", { duration: .45, ease: "power3" });
      addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; M.cur.classList.add("on"); dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY); }, { passive: true });
      document.addEventListener("pointerleave", () => M.cur.classList.remove("on"));
      document.addEventListener("pointerover", e => {
        const t = e.target.closest && e.target.closest("[data-cursor], a, button, input, select, textarea, label, [role=button]");
        const txt = t && t.getAttribute("data-cursor");
        M.cur.classList.toggle("hover", !!t && !txt);
        M.cur.classList.toggle("label", !!txt);
        M.cur.classList.toggle("text", !!t && /INPUT|TEXTAREA|SELECT/.test(t.tagName));
        if (txt) lab.textContent = txt;
      });
    }
    const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; M.prog.firstChild.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; };
    addEventListener("scroll", upd, { passive: true }); upd();
  }

  // ---------------------------------------------------------------- smooth scroll
  function setupLenis() {
    if (!M.on || !FINE || typeof window.Lenis !== "function") return;
    try {
      M.lenis = new window.Lenis({ lerp: .1, smoothWheel: true, prevent: n => !!(n.closest && n.closest(".chat-pop, .modal, .tbl-wrap, .rail, .day-track, [data-lenis-prevent]")) });
      M.lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(t => M.lenis && M.lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    } catch (e) { M.lenis = null; }
  }
  M.top = () => { if (M.lenis) M.lenis.scrollTo(0, { immediate: true, force: true }); scrollTo(0, 0); };
  M.stop = () => M.lenis && M.lenis.stop(); M.start = () => M.lenis && M.lenis.start();

  // ---------------------------------------------------------------- loader
  M.loader = () => new Promise(res => {
    if (!M.on) return res();
    const L = document.createElement("div"); L.className = "m-loader"; L.setAttribute("aria-hidden", "true");
    L.innerHTML = `<div class="m-lp top"></div><div class="m-lp bot"></div><div class="m-lc"><span class="m-mark big"><i></i><i></i><i></i></span>
      <div class="m-lword">${"STAY&DINE".split("").map(c => `<span>${c === "&" ? "&amp;" : c}</span>`).join("")}</div>
      <div class="m-lbar"><i></i></div><div class="m-lrow"><span class="m-lcount">000</span><span>Preparing your stay</span></div></div>
      <div class="m-lfoot"><span>Hotel &amp; Kitchen · Ocean Drive, Miami Beach</span><span>AI concierge online</span></div>`;
    document.body.appendChild(L);
    const cnt = $(".m-lcount", L), bar = $(".m-lbar i", L), o = { v: 0 }; let done = false;
    const fin = () => { if (done) return; done = true; res(); };
    const tl = gsap.timeline({ onComplete: () => L.remove() });
    tl.from($$(".m-mark.big i", L), { scaleX: 0, transformOrigin: "0% 50%", duration: .6, stagger: .1, ease: "expo.inOut" })
      .from($$(".m-lword span", L), { yPercent: 115, duration: .8, stagger: .04, ease: "expo.out" }, .25)
      .from($$(".m-lrow, .m-lfoot", L), { opacity: 0, duration: .5 }, .2)
      .to(o, { v: 100, duration: 1.3, ease: "power2.inOut", onUpdate: () => { cnt.textContent = String(Math.round(o.v)).padStart(3, "0"); bar.style.transform = `scaleX(${o.v / 100})`; } }, .1)
      .addLabel("out", 1.5)
      .to($$(".m-lc, .m-lfoot", L), { opacity: 0, y: -14, duration: .3, ease: "power2.in" }, "out")
      .to($(".m-lp.top", L), { yPercent: -100, duration: .95, ease: "expo.inOut" }, "out+=.12")
      .to($(".m-lp.bot", L), { yPercent: 100, duration: .95, ease: "expo.inOut" }, "out+=.12")
      .call(fin, null, "out+=.35");
    const skip = () => { if (tl.time() < tl.labels.out) tl.seek("out"); };
    ["pointerdown", "keydown", "wheel", "touchstart"].forEach(ev => addEventListener(ev, skip, { once: true, passive: true }));
    setTimeout(() => { fin(); }, 4000);
  });

  // ---------------------------------------------------------------- page wipe
  M.leave = label => new Promise(res => {
    if (!M.on) return res();
    $(".m-wipe-label", M.wipe).textContent = label || "Stay&Dine";
    M.wipe.classList.add("on");
    const tl = gsap.timeline({ onComplete: res });
    tl.fromTo(M.wipe, { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: .7, ease: "power4.inOut" })
      .fromTo($$(".m-wipe .m-mark i"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: .5, stagger: .06, ease: "expo.out" }, .25)
      .fromTo(".m-wipe-label", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .35 }, .35);
    setTimeout(res, 1500);
  });
  M.reveal = () => { if (!M.on || !M.wipe.classList.contains("on")) return; gsap.to(M.wipe, { clipPath: "inset(0% 0% 100% 0%)", duration: .85, ease: "power4.inOut", delay: .08, onComplete: () => M.wipe.classList.remove("on") }); };

  // ---------------------------------------------------------------- helpers
  const inView = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight * .95; };
  M.inView = inView;
  M.once = (trigger, fn, start = "top 86%") => { if (inView(trigger)) M.after(fn); else ScrollTrigger.create({ trigger, start, once: true, onEnter: fn }); };

  /** Split a plain-text heading into masked lines by measuring wrapped words. */
  function splitLines(el) {
    if (el.dataset.split === "done" || el.querySelector(".ln")) return;
    if (el.children.length) { el.innerHTML = `<span class="ln"><span class="li">${el.innerHTML}</span></span>`; el.dataset.split = "done"; return; }
    const words = el.textContent.trim().split(/\s+/); el.innerHTML = words.map(w => `<span class="w">${esc(w)}</span>`).join(" ");
    const groups = []; let top = null, cur = [];
    $$(".w", el).forEach(w => { if (top === null || Math.abs(w.offsetTop - top) > 4) { if (cur.length) groups.push(cur); cur = []; top = w.offsetTop; } cur.push(w.textContent); });
    if (cur.length) groups.push(cur);
    el.innerHTML = groups.map(g => `<span class="ln"><span class="li">${esc(g.join(" "))}</span></span>`).join(""); el.dataset.split = "done";
  }

  const AUTO_SPLIT = ".page-head h1, .section-head h2, .confirm h1, .panel > h2:first-child, [data-split]";
  const AUTO_REVEAL = ".room-card, .dish, .feature, .flow-step, .review, .list-item, .stat, .box, .cart-line, .duo-card, .overview, .bill, .panel, .note, .filterbar, .picks, .amen-list > div, .spec > div, .sum, .cap, .gl-item, .rl-row, [data-reveal]";
  const AUTO_CLIP = ".gallery, .connected .photo, .duo-card, [data-clip]";

  // ---------------------------------------------------------------- per-page enter
  M.cleanup = () => {
    if (M.ctx) { try { M.ctx.revert(); } catch (e) { } M.ctx = null; }
    if (HAS) ScrollTrigger.getAll().forEach(t => t.kill());
  };
  M.enter = (root, path, quiet) => {
    M.cleanup();
    magnetize(root);
    if (!M.on) { M.hooks.forEach(([t, fn]) => { if (t(path)) try { fn(root, { quiet: true, static: true }); } catch (e) { console.error(e); } }); return; }
    M.ctx = gsap.context(() => {
      if (!quiet) {
        $$(AUTO_SPLIT, root).forEach(splitLines);
        $$("[data-lines], " + AUTO_SPLIT, root).forEach(h => {
          const lis = $$(".li", h); if (!lis.length) return;
          gsap.set(lis, { yPercent: 118 });
          M.once(h, () => gsap.to(lis, { yPercent: 0, duration: 1.25, stagger: .1, ease: "expo.out" }));
        });
        const rv = $$(AUTO_REVEAL, root).filter(el => !el.closest(".hero, .day, .flow-pin, .m-noauto") && !el.matches(AUTO_CLIP));
        if (rv.length) {
          gsap.set(rv, { opacity: 0, y: 40 });
          const first = rv.filter(inView), rest = rv.filter(x => !first.includes(x));
          M.after(() => gsap.to(first, { opacity: 1, y: 0, duration: 1.1, stagger: .06, ease: "power4.out", delay: .15 }));
          ScrollTrigger.batch(rest, { start: "top 92%", once: true, onEnter: b => gsap.to(b, { opacity: 1, y: 0, duration: 1.1, stagger: .07, ease: "power4.out", overwrite: true }) });
        }
        $$(AUTO_CLIP, root).forEach(el => {
          if (el.closest(".m-noauto")) return;
          const img = el.querySelector("img"), dir = el.getAttribute("data-clip");
          const from = { left: "inset(0% 100% 0% 0%)", right: "inset(0% 0% 0% 100%)" }[dir] || "inset(100% 0% 0% 0%)";
          gsap.set(el, { clipPath: from }); if (img) gsap.set(img, { scale: 1.3 });
          M.once(el, () => { gsap.to(el, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.5, ease: "expo.inOut" }); if (img) gsap.to(img, { scale: 1, duration: 2, ease: "expo.out", delay: .1 }); });
        });
        $$(".page-head p, .page-head .crumbs, .page-head .btn, .resto-hero .wrap > * > *:not(h1), [data-fade]", root).forEach(el => { gsap.set(el, { opacity: 0, y: 20 }); M.after(() => gsap.to(el, { opacity: 1, y: 0, duration: 1, delay: .4, ease: "power4.out" })); });
      }
      // scroll-linked (always rebuilt)
      $$("[data-par]", root).forEach(el => {
        const s = parseFloat(el.dataset.par) || .1, trg = el.closest("section, .ph, figure, .rec-card, .duo-card") || el.parentElement;
        gsap.fromTo(el, { yPercent: -s * 100 }, { yPercent: s * 100, ease: "none", scrollTrigger: { trigger: trg, start: "top bottom", end: "bottom top", scrub: true } });
      });
      $$(".resto-hero > img, .auth .side img, .page-hero-img img", root).forEach(img => {
        gsap.fromTo(img, { scale: 1.15, yPercent: -4 }, { scale: 1.02, yPercent: 6, ease: "none", scrollTrigger: { trigger: img.parentElement, start: "top top", end: "bottom top", scrub: true } });
      });
      $$("[data-words]", root).forEach(el => {
        if (!el.dataset.wsplit) { el.innerHTML = el.textContent.trim().split(/\s+/).map(w => `<span class="w">${esc(w)}</span>`).join(" "); el.dataset.wsplit = 1; }
        gsap.fromTo($$(".w", el), { opacity: .14 }, { opacity: 1, stagger: .1, ease: "none", scrollTrigger: { trigger: el, start: "top 82%", end: "bottom 45%", scrub: .6 } });
      });
      $$("[data-count]", root).forEach(el => {
        const to = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0), o = { v: 0 }, fmt = x => x.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
        if (quiet) { el.textContent = fmt(to); return; }
        el.textContent = fmt(0);
        M.once(el, () => gsap.to(o, { v: to, duration: 2.2, ease: "power3.out", onUpdate: () => el.textContent = fmt(o.v) }), "top 90%");
      });
      $$("[data-marquee]", root).forEach(marquee);
      M.hooks.forEach(([t, fn]) => { if (t(path)) try { fn(root, { quiet }); } catch (e) { console.error(e); } });
    }, root);
    requestAnimationFrame(() => ScrollTrigger.refresh());
    setTimeout(() => ScrollTrigger.refresh(), 900);
  };

  function marquee(sec) {
    const tws = $$(".mq-track", sec).map((tr, i) => gsap.fromTo(tr, { xPercent: i % 2 ? -50 : 0 }, { xPercent: i % 2 ? 0 : -50, duration: i % 2 ? 44 : 36, ease: "none", repeat: -1 }));
    const skew = gsap.quickTo($$(".mq-track", sec), "skewX", { duration: .5, ease: "power3" });
    ScrollTrigger.create({ trigger: sec, start: "top bottom", end: "bottom top", onUpdate: self => {
      const v = self.getVelocity(); if (!v) return; const d = v < 0 ? -1 : 1;
      skew(gsap.utils.clamp(-8, 8, v / -300));
      tws.forEach(t => { gsap.to(t, { timeScale: d * (1 + Math.min(4, Math.abs(v) / 500)), duration: .25, overwrite: true }); gsap.to(t, { timeScale: d, duration: 1.2, delay: .3, ease: "power2.out" }); });
      gsap.delayedCall(.35, () => skew(0));
    } });
  }

  function magnetize(root) {
    if (!M.on || !FINE) return;
    $$("[data-magnetic]", root).forEach(el => {
      if (el._mag) return; el._mag = 1;
      const x = gsap.quickTo(el, "x", { duration: .6, ease: "elastic.out(1,.4)" }), y = gsap.quickTo(el, "y", { duration: .6, ease: "elastic.out(1,.4)" });
      el.addEventListener("pointermove", e => { const b = el.getBoundingClientRect(); x((e.clientX - b.left - b.width / 2) * .35); y((e.clientY - b.top - b.height / 2) * .35); });
      el.addEventListener("pointerleave", () => { x(0); y(0); });
    });
  }
  M.magnetize = magnetize;

  M.boot = () => { chrome(); setupLenis(); document.documentElement.classList.toggle("m-on", M.on); document.documentElement.classList.toggle("m-pin", M.pinMode()); };
  addEventListener("resize", () => { document.documentElement.classList.toggle("m-pin", M.pinMode()); });
})();
