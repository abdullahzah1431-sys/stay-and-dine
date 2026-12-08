/* Stay&Dine — shared UI: helpers, global layout (navbar, footer, floating assistant), modals, toasts, auth gate */
(function () {
  const { HOTEL } = window.SD_DATA;
  const UI = {};
  UI.$ = (s, r = document) => r.querySelector(s);
  UI.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  UI.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  UI.money = (n, dec) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: dec ?? (Number.isInteger(+n) ? 0 : 2), maximumFractionDigits: dec ?? 2 });
  UI.money2 = n => UI.money(n, 2);
  UI.date = (iso, opt = { weekday: "short", month: "short", day: "numeric" }) => { if (!iso) return ""; const d = iso.length > 10 ? new Date(iso) : Store.util.parse(iso); return d.toLocaleDateString("en-US", opt); };
  UI.time = iso => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  UI.initials = n => String(n || "?").split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase();
  UI.go = (path) => { if (location.hash === "#" + path) window.App.route(); else location.hash = path; };
  UI.stars = n => "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n));
  UI.riskBadge = r => r ? `<span class="badge ${r.level === "High" ? "b-bad" : r.level === "Medium" ? "b-warn" : "b-ok"}"><span class="dot" style="background:currentColor"></span>${r.level}</span>` : "";
  UI.sentBadge = s => s ? `<span class="badge ${s.label === "Positive" ? "b-ok" : "b-bad"}"><i class="bi ${s.label === "Positive" ? "bi-emoji-smile" : "bi-emoji-frown"}"></i>${s.label} · ${Math.round(s.confidence * 100)}%</span>` : "";
  UI.statusBadge = st => {
    const map = { Confirmed: "b-blue", "Checked in": "b-ok", "Checked out": "b-gray", Cancelled: "b-bad", Received: "b-blue", Preparing: "b-warn", Ready: "b-ai", Delivered: "b-ok", Paid: "b-ok" };
    return `<span class="badge ${map[st] || "b-gray"}">${UI.esc(st)}</span>`;
  };
  UI.spinner = (label = "Thinking") => `<span class="row" style="gap:8px;color:var(--ink-2)"><i class="bi bi-arrow-repeat spin"></i>${label}…</span>`;

  // ---------- toast ----------
  UI.toast = (msg, kind = "") => {
    let box = UI.$(".toasts"); if (!box) { box = document.createElement("div"); box.className = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div"); t.className = "toast " + kind; t.setAttribute("role", "status");
    t.innerHTML = `<i class="bi ${kind === "ok" ? "bi-check-circle-fill" : kind === "bad" ? "bi-exclamation-circle-fill" : "bi-info-circle-fill"}"></i><span>${msg}</span>`;
    box.appendChild(t); setTimeout(() => { t.style.transition = "opacity .3s"; t.style.opacity = 0; setTimeout(() => t.remove(), 300); }, 2800);
  };

  // ---------- modal ----------
  UI.modal = (html, { wide = false, onClose } = {}) => {
    const ov = document.createElement("div"); ov.className = "overlay";
    ov.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true"><button class="icon-btn x" aria-label="Close"><i class="bi bi-x-lg"></i></button>${html}</div>`;
    const close = () => { ov.remove(); document.removeEventListener("keydown", esc); onClose && onClose(); };
    const esc = e => { if (e.key === "Escape") close(); };
    ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
    ov.querySelector(".x").onclick = close; document.addEventListener("keydown", esc);
    document.body.appendChild(ov); setTimeout(() => ov.querySelector("input,button:not(.x)")?.focus(), 50);
    return { el: ov.querySelector(".modal"), close };
  };

  // ---------- auth forms (used by the Login/Register pages and the in-place sign-in gate) ----------
  UI.authForm = (mode, reason) => `
    <div class="auth-card" data-mode="${mode}">
      <div class="stack" style="gap:6px">
        ${reason ? `<span class="badge b-ai" style="align-self:flex-start"><i class="bi bi-shield-lock"></i>${UI.esc(reason)}</span>` : ""}
        <h1>${mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p class="muted">${mode === "login" ? "Log in to manage bookings, orders and your bill." : "One account for your room, your table and your bill."}</p>
      </div>
      <form class="stack" novalidate data-auth="${mode}">
        ${mode === "register" ? `<div class="field"><label for="a-name">Full name</label><input class="input" id="a-name" name="name" autocomplete="name" placeholder="Sara Ahmed"></div>` : ""}
        <div class="field"><label for="a-email">Email</label><input class="input" id="a-email" name="email" type="email" autocomplete="email" placeholder="you@example.com"></div>
        <div class="field"><label for="a-pass">Password</label><input class="input" id="a-pass" name="password" type="password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" placeholder="${mode === "login" ? "Your password" : "At least 6 characters"}"></div>
        ${mode === "register" ? `<div class="field"><label for="a-pass2">Confirm password</label><input class="input" id="a-pass2" name="password2" type="password" autocomplete="new-password" placeholder="Repeat password"></div>` : ""}
        <div class="err" style="color:var(--error);font-size:.85rem" data-err></div>
        ${mode === "login" ? `<div class="row" style="justify-content:flex-end;margin-top:-6px"><button type="button" class="btn-link" data-forgot style="background:none;border:0;color:var(--blue);font-weight:500;cursor:pointer;font-size:.85rem">Forgot password?</button></div>` : ""}
        <button class="btn btn-primary btn-lg btn-block" type="submit"><i class="bi ${mode === "login" ? "bi-box-arrow-in-right" : "bi-person-plus"}"></i>${mode === "login" ? "Log in" : "Create account"}</button>
      </form>
      <p class="muted" style="text-align:center;font-size:.9rem">${mode === "login" ? `New to Stay&Dine? <a href="#" data-switch="register">Create an account</a>` : `Already have an account? <a href="#" data-switch="login">Log in</a>`}</p>
      ${mode === "login" ? `<div class="demo-creds"><b style="color:var(--ink)">Demo accounts</b>
        <button type="button" data-demo="sara@example.com|guest123">Guest · sara@example.com / guest123</button>
        <button type="button" data-demo="admin@stayanddine.com|admin123">Staff · admin@stayanddine.com / admin123</button></div>` : ""}
    </div>`;

  UI.bindAuth = (root, onDone, reason) => {
    const form = root.querySelector("form[data-auth]"); const mode = form.dataset.auth;
    const err = root.querySelector("[data-err]");
    root.querySelectorAll("[data-switch]").forEach(a => a.onclick = e => {
      e.preventDefault(); const card = root.querySelector(".auth-card"); const box = card.parentElement;
      box.innerHTML = UI.authForm(a.dataset.switch, reason); UI.bindAuth(box, onDone, reason);
    });
    root.querySelectorAll("[data-demo]").forEach(b => b.onclick = () => { const [e, p] = b.dataset.demo.split("|"); form.email.value = e; form.password.value = p; form.requestSubmit(); });
    const fg = root.querySelector("[data-forgot]"); if (fg) fg.onclick = () => {
      const em = form.email.value.trim();
      err.style.color = "var(--success)"; err.textContent = em ? `If ${em} has an account, a reset link is on its way.` : "Enter your email above and we'll send you a reset link.";
    };
    form.onsubmit = async e => {
      e.preventDefault(); err.style.color = "var(--error)"; err.textContent = "";
      form.querySelectorAll(".input").forEach(i => i.classList.remove("invalid"));
      const f = Object.fromEntries(new FormData(form)); const bad = (n, m) => { form[n].classList.add("invalid"); err.textContent = m; form[n].focus(); };
      if (mode === "register" && (!f.name || f.name.trim().length < 2)) return bad("name", "Enter your full name.");
      if (!/^\S+@\S+\.\S+$/.test(f.email || "")) return bad("email", "Enter a valid email address.");
      if (!f.password || (mode === "register" && f.password.length < 6)) return bad("password", mode === "register" ? "Use at least 6 characters for your password." : "Enter your password.");
      if (mode === "register" && f.password !== f.password2) return bad("password2", "The passwords don't match.");
      const res = await (mode === "login" ? Store.login(f.email, f.password) : Store.register(f));   // the server checks the password
      if (res.error) { err.textContent = res.error; return; }
      UI.toast(mode === "login" ? `Welcome back, ${res.user.name.split(" ")[0]}` : `Account created. Welcome, ${res.user.name.split(" ")[0]}`, "ok");
      UI.renderNav(); onDone && onDone(res.user);
    };
  };

  /** Gate an account action. Runs `action` immediately when signed in; otherwise signs in on the spot and then continues. */
  UI.requireAuth = (reason, action) => {
    const u = Store.user(); if (u) return action(u);
    const m = UI.modal(`<div class="authbox"></div>`);
    const box = m.el.querySelector(".authbox"); box.innerHTML = UI.authForm("login", reason);
    UI.bindAuth(box, user => { m.close(); action(user); }, reason);
  };

  // ---------- global layout ----------
  const NAV = [["/", "bi-house", "Home"], ["/rooms", "bi-door-open", "Rooms"], ["/restaurant", "bi-cup-hot", "Restaurant"], ["/assistant", "bi-robot", "AI Assistant"], ["/reviews", "bi-star", "Reviews"]];
  UI.renderNav = () => {
    const nav = UI.$("#nav"); if (!nav) return;
    const u = Store.user(), n = Store.cartCount(), path = (location.hash.slice(1) || "/").split("?")[0];
    const active = p => p === "/" ? path === "/" : path.startsWith(p) || (p === "/rooms" && path.startsWith("/book")) || (p === "/restaurant" && (path.startsWith("/cart") || path.startsWith("/reserve")));
    nav.innerHTML = `<div class="wrap">
      <a class="brand" href="#/" aria-label="Stay&Dine home"><span class="brand-mark"><i class="bi bi-building"></i></span><span>Stay<b>&amp;</b>Dine</span></a>
      <nav class="nav-links" id="navlinks">${NAV.filter(([p]) => !(p === "/assistant" && !Config.feature("chatbot")) && !(p === "/reviews" && !Config.feature("reviews"))).map(([p, i, l]) => `<a href="#${p}" class="${active(p) ? "on" : ""}"><i class="bi ${i}"></i>${l}</a>`).join("")}</nav>
      <div class="nav-actions">
        <a class="icon-btn cart-btn" href="#/cart" aria-label="Cart, ${n} items"><i class="bi bi-cart3"></i>${n ? `<span class="cart-badge">${n}</span>` : ""}</a>
        ${u ? `<div style="position:relative"><button class="profile-btn" id="pbtn" aria-haspopup="true"><span class="avatar">${UI.initials(u.name)}</span><span class="pname">${UI.esc(u.name.split(" ")[0])}</span><i class="bi bi-chevron-down" style="font-size:.75rem;color:var(--ink-3)"></i></button>
          <div class="menu-pop" id="pmenu"><div class="who"><b>${UI.esc(u.name)}</b><div class="subtle">${UI.esc(u.email)}</div></div>
          ${u.role === "admin" ? `<a href="#/admin"><i class="bi bi-speedometer2"></i>Admin dashboard</a>` : ""}
          <a href="#/profile"><i class="bi bi-person-circle"></i>My profile</a><a href="#/profile/bookings"><i class="bi bi-calendar3"></i>My bookings</a>
          <a href="#/profile/orders"><i class="bi bi-receipt"></i>My orders</a><a href="#/bill"><i class="bi bi-wallet2"></i>My bill</a>
          <button id="logout"><i class="bi bi-box-arrow-right"></i>Log out</button></div></div>`
        : `<a class="btn btn-ghost btn-sm" href="#/login"><i class="bi bi-person-circle"></i>Log in</a>`}
        <button class="icon-btn burger" id="burger" aria-label="Menu"><i class="bi bi-list"></i></button>
      </div></div>`;
    const pb = UI.$("#pbtn"), pm = UI.$("#pmenu");
    if (pb) pb.onclick = e => { e.stopPropagation(); pm.classList.toggle("open"); };
    const lo = UI.$("#logout"); if (lo) lo.onclick = () => { Store.logout(); UI.toast("You've been logged out"); UI.renderNav(); UI.go("/"); };
    UI.$("#burger").onclick = () => UI.$("#navlinks").classList.toggle("open");
  };

  UI.footer = () => `<div class="wrap"><div class="footer-grid">
      <div><a class="brand" href="#/"><span class="brand-mark"><i class="bi bi-building"></i></span><span>Stay&amp;Dine</span></a>
        <p style="max-width:300px;font-size:.9rem">A boutique hotel and kitchen on Ocean Drive, with an AI concierge that looks after your room, your table and your bill.</p>
        <div class="socials"><a href="https://facebook.com" target="_blank" rel="noopener" aria-label="Facebook"><i class="bi bi-facebook"></i></a><a href="https://instagram.com" target="_blank" rel="noopener" aria-label="Instagram"><i class="bi bi-instagram"></i></a></div></div>
      <div><h4>Contact</h4><ul><li><i class="bi bi-telephone"></i><span>${HOTEL.phone}</span></li><li><i class="bi bi-envelope"></i><span>${HOTEL.email}</span></li><li><i class="bi bi-geo-alt"></i><span>${HOTEL.address}</span></li></ul></div>
      <div><h4>Explore</h4><ul><li><a href="#/rooms">Rooms &amp; suites</a></li><li><a href="#/restaurant">Restaurant menu</a></li><li><a href="#/reserve">Reserve a table</a></li><li><a href="#/reviews">Guest reviews</a></li></ul></div>
      <div><h4>Your stay</h4><ul><li><a href="#/profile/bookings">My bookings</a></li><li><a href="#/bill">My bill</a></li><li><a href="#/assistant">AI Assistant</a></li><li><a href="#/admin">Staff portal</a></li></ul></div>
    </div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Stay&amp;Dine Hotel &amp; Kitchen. All rights reserved.</span><span>Check-in ${HOTEL.checkIn} · Check-out ${HOTEL.checkOut}</span></div></div>`;

  window.UI = UI;
})();
