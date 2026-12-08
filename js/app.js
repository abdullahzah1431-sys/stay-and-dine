/* Stay&Dine — app router. One web app: guest site + admin dashboard share the same store, AI layer and session. */
(function () {
  const AUTH = new Set(["/bill", "/profile", "/booked", "/ordered"]); // pages that need a signed-in guest
  const routes = [
    [/^\/$/, () => Pages.home()],
    [/^\/rooms$/, () => Pages.rooms()],
    [/^\/rooms\/([\w-]+)$/, m => Pages.roomDetail({ id: m[1] })],
    [/^\/book\/([\w-]+)$/, m => Pages.book({ id: m[1] })],
    [/^\/booked\/([\w-]+)$/, m => Pages.booked({ id: m[1] })],
    [/^\/restaurant$/, () => Menu.restaurant()],
    [/^\/cart$/, () => Menu.cart()],
    [/^\/ordered\/([\w-]+)$/, m => Menu.ordered({ id: m[1] })],
    [/^\/reserve$/, () => Menu.reserve()],
    [/^\/assistant$/, () => Chat.page()],
    [/^\/reviews$/, () => Pages.reviews()],
    [/^\/bill$/, () => Pages.bill()],
    [/^\/profile(?:\/(\w+))?$/, m => Pages.profile({ tab: m[1] || "overview" })],
    [/^\/login$/, (m, q) => Pages.login({}, q)],
    [/^\/register$/, (m, q) => Pages.register({}, q)],
    [/^\/admin(?:\/(\w+))?$/, m => Admin.page({ section: m[1] || "dashboard" })]
  ];

  const App = window.App = { current: "/", last: null };
  const LABELS = { "/": "Home", "/rooms": "Rooms & suites", "/restaurant": "Stay&Dine Kitchen", "/cart": "Your cart", "/reserve": "Reserve a table", "/assistant": "AI concierge",
    "/reviews": "Guest reviews", "/bill": "My bill", "/profile": "My account", "/login": "Log in", "/register": "Create account", "/admin": "Staff portal", "/book": "Booking", "/booked": "Confirmed", "/ordered": "Order placed" };
  App.label = path => { const k = Object.keys(LABELS).sort((a, b) => b.length - a.length).find(k => k === "/" ? path === "/" : path.startsWith(k)); return LABELS[k] || "Stay&Dine"; };

  /** Render the current hash. Called directly for re-renders (quiet), via navigate() for page changes. */
  App.route = () => {
    const raw = location.hash.slice(1) || "/";
    const [path, qs] = raw.split("?");
    const q = Object.fromEntries(new URLSearchParams(qs || ""));
    const sameView = App.last === raw;
    App.current = path;
    const main = document.getElementById("main"), nav = document.getElementById("nav"), foot = document.getElementById("footer");

    if ([...AUTH].some(p => path === p || path.startsWith(p + "/")) && !Store.user()) { location.replace("#/login?return=" + encodeURIComponent(path)); return; }
    if ((path === "/login" || path === "/register") && Store.user() && !q.return) { location.replace(Store.user().role === "admin" ? "#/admin" : "#/profile"); return; }

    const gate = [["/reserve", "reservations", "Table reservations are paused", "Walk-ins are welcome, and you can still order to your room or take away.", "#/restaurant", "See the menu"],
      ["/book", "onlineBooking", "Online booking is paused", `Please call us on ${UI.esc(Store.db.catalog.hotel.phone)} and the front desk will book your stay.`, "#/rooms", "Browse rooms"],
      ["/reviews", "reviews", "Reviews are taking a short break", "We're updating this page. Please check back soon.", "#/", "Back to home"],
      ["/assistant", "chatbot", "The AI concierge is offline", `The front desk can help on ${UI.esc(Store.db.catalog.hotel.phone)}.`, "#/", "Back to home"]].find(g => (path === g[0] || path.startsWith(g[0] + "/")) && !Config.feature(g[1]));
    let view;
    if (gate) view = { title: gate[2] + " · Stay&Dine", html: `<header class="page-head"><div class="wrap"><div><h1>${gate[2]}</h1></div></div></header><section class="section"><div class="wrap empty"><span class="ico"><i class="bi bi-pause-circle"></i></span><p class="muted">${gate[3]}</p><a class="btn btn-primary" href="${gate[4]}">${gate[5]}</a></div></section>` };
    else for (const [re, fn] of routes) { const m = path.match(re); if (m) { view = fn(m, q); break; } }
    if (!view) view = Pages.notFound();
    if (!path.startsWith("/admin")) Admin.unmount();

    const isAdmin = !!view.admin;
    nav.hidden = isAdmin; foot.hidden = isAdmin || !!view.bare;
    Chat.setFabVisible(!isAdmin && path !== "/assistant" && Config.feature("chatbot"));
    App.announce(!isAdmin);
    document.title = view.title || "Stay&Dine";
    const keepY = sameView ? scrollY : 0;
    Motion.cleanup();
    if (!sameView) Motion.top();
    main.innerHTML = view.html;
    if (!isAdmin) UI.renderNav();
    try { view.mount && view.mount(main); } catch (e) { console.error(e); }
    App.last = raw;
    Motion.enter(main, path, sameView);
    if (!sameView) { Motion.top(); main.focus({ preventScroll: true }); }
    else if (keepY) { if (Motion.lenis) Motion.lenis.scrollTo(keepY, { immediate: true, force: true }); scrollTo(0, keepY); }
  };

  let annClosed = false;
  App.announce = show => {
    const a = Store.db.settings.announcement; let el = document.getElementById("announce");
    if (!show || !a.on || !a.text.trim() || annClosed) { el && el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "announce"; el.className = "announce"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.innerHTML = `<i class="bi bi-megaphone"></i><span>${UI.esc(a.text)}</span><button aria-label="Dismiss announcement"><i class="bi bi-x"></i></button>`;
    el.querySelector("button").onclick = () => { annClosed = true; el.remove(); };
  };

  let busy = false, queued = false;
  App.navigate = async () => {
    if (busy) { queued = true; return; }
    busy = true;
    const raw = location.hash.slice(1) || "/", path = raw.split("?")[0];
    const change = App.last !== null && raw !== App.last;
    if (change && Motion.on) { Motion.newGate(); await Motion.leave(App.label(path)); }
    else if (change) Motion.newGate();
    document.querySelector(".chat-pop.floating") && Chat.close();
    App.route();
    if (change) { Motion.reveal(); setTimeout(Motion.open, 280); }
    busy = false;
    if (queued) { queued = false; App.navigate(); }
  };

  const boot = () => {
    document.getElementById("footer").innerHTML = UI.footer();
    Motion.boot();
    Chat.mountFab();
    document.addEventListener("click", e => { if (!e.target.closest("#pbtn")) document.getElementById("pmenu")?.classList.remove("open"); if (e.target.closest(".nav-links a")) document.getElementById("navlinks")?.classList.remove("open"); });
    window.addEventListener("hashchange", App.navigate);
    Motion.newGate();
    App.route();
    Motion.loader().then(Motion.open);
  };
  const start = () => Promise.resolve(window.SD_READY).then(boot, boot); // wait (briefly) for server data so the first paint is already up to date
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
