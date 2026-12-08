/* Stay&Dine — AI assistant (one engine for the floating popup and the full Assistant page; shared history) */
(function () {
  const { esc, money } = UI;
  const C = window.Chat = {};
  const QUICK = ["Book a room", "Order food", "Check my bill", "Hotel timings"];
  let busy = false;

  const greet = () => ({ who: "bot", text: `Hi${Store.user() ? " " + Store.user().name.split(" ")[0] : ""}, I'm the ${UI.esc(Store.db.settings.ai.assistantName || "Stay&Dine concierge")}. I can book rooms, order food to your room or table, reserve tables and show your bill.`, suggestions: QUICK });
  const history = () => { if (!Store.db.chat.length) { Store.db.chat.push(greet()); Store.save(); } return Store.db.chat; };

  const cardHtml = c => {
    if (c.kind === "room") { const r = Store.room(c.id); return `<div class="it"><img src="${r.img}" alt=""><div><b style="font-size:.85rem">${esc(r.name)}</b><div class="subtle" style="font-size:.75rem">${money(Store.roomPrice(r))}/night · up to ${r.guests}</div></div><a class="btn btn-primary btn-sm" href="#/book/${r.id}" data-chatnav>Book</a></div>`; }
    const d = Store.dish(c.id); return `<div class="it"><img src="${d.img}" alt=""><div><b style="font-size:.85rem">${esc(d.name)}</b><div class="subtle" style="font-size:.75rem">${money(d.price)} · ★ ${d.rating}</div></div><button class="btn btn-ghost btn-sm" data-chatadd="${d.id}"><i class="bi bi-cart-plus"></i></button></div>`;
  };
  const actionBtns = a => {
    if (!a) return "";
    const b = (href, icon, label, primary) => `<a class="btn ${primary ? "btn-primary" : "btn-ghost"} btn-sm" href="${href}" data-chatnav><i class="bi ${icon}"></i>${label}</a>`;
    switch (a.type) {
      case "add_to_cart": return `<div class="acts">${b("#/cart", "bi-cart3", "View cart", true)}${b("#/restaurant", "bi-cup-hot", "Menu")}</div>`;
      case "open_reservation": return `<div class="acts">${b("#/reserve", "bi-calendar-check", "Confirm reservation", true)}</div>`;
      case "open_bill": return `<div class="acts">${b("#/bill", "bi-wallet2", "Open my bill", true)}</div>`;
      case "login": return `<div class="acts">${b("#/login?return=" + encodeURIComponent("/bill"), "bi-box-arrow-in-right", "Log in", true)}</div>`;
      case "open_menu": return `<div class="acts">${b("#/restaurant", "bi-cup-hot", "Open the menu", true)}</div>`;
      case "suggest_rooms": return `<div class="acts">${b("#/rooms", "bi-door-open", "All rooms")}</div>`;
      default: return "";
    }
  };
  const msgHtml = (m, last) => m.who === "me" ? `<div class="msg me">${esc(m.text)}</div>` :
    `<div class="msg bot">${esc(m.text)}${m.cards ? `<div class="card-mini">${m.cards.map(cardHtml).join("")}</div>` : ""}${actionBtns(m.action)}</div>`;

  C.render = (container) => {
    container.innerHTML = `<div class="chat-head"><span class="bot"><i class="bi bi-robot"></i></span><div style="flex:1;min-width:0"><b>${UI.esc(Store.db.settings.ai.assistantName || "Stay&Dine Concierge")}</b><small><span class="dot"></span>Online · replies instantly</small></div>
      <button class="icon-btn" data-reset title="Clear conversation" aria-label="Clear conversation"><i class="bi bi-arrow-counterclockwise"></i></button>${container.classList.contains("floating") ? `<button class="icon-btn" data-close aria-label="Close assistant"><i class="bi bi-x-lg"></i></button>` : ""}</div>
      <div class="chat-body" aria-live="polite"></div><div class="quick"></div>
      <form class="chat-input"><input class="input" placeholder="Ask anything, e.g. “order a latte to my room”" aria-label="Message" autocomplete="off"><button type="button" class="icon-btn" data-mic title="Voice input" aria-label="Voice input"><i class="bi bi-mic"></i></button><button class="btn btn-gold send" aria-label="Send"><i class="bi bi-send"></i></button></form>`;
    const body = container.querySelector(".chat-body"), quick = container.querySelector(".quick"), form = container.querySelector("form"), input = form.querySelector("input");
    const draw = (typing) => {
      const H = history(); body.innerHTML = H.map(m => msgHtml(m)).join("") + (typing ? `<div class="msg bot typing"><span></span><span></span><span></span></div>` : "");
      const last = [...H].reverse().find(m => m.who === "bot"); quick.innerHTML = (last?.suggestions || QUICK).map(s => `<button class="chip" type="button">${esc(s)}</button>`).join("");
      quick.querySelectorAll(".chip").forEach(c => c.onclick = () => send(c.textContent));
      body.querySelectorAll("[data-chatadd]").forEach(b => b.onclick = () => { Store.addToCart(b.dataset.chatadd); UI.renderNav(); UI.toast(`${esc(Store.dish(b.dataset.chatadd).name)} added to cart`, "ok"); });
      body.querySelectorAll("[data-chatnav]").forEach(a => a.addEventListener("click", () => { if (container.classList.contains("floating")) C.close(); }));
      body.scrollTop = body.scrollHeight;
    };
    const send = async (text) => {
      text = String(text).trim(); if (!text || busy) return;
      const map = { "View cart": () => UI.go("/cart"), "Open my bill": () => UI.go("/bill"), "Show the menu": () => UI.go("/restaurant") };
      if (map[text]) { map[text](); if (container.classList.contains("floating")) C.close(); return; }
      busy = true; history().push({ who: "me", text }); Store.save(); draw(true); input.value = "";
      const u = Store.user();
      const res = await API.chat(text, { guest_id: u?.id || null, room: u ? Store.activeStay(u.id)?.roomNo || null : null, conversation_id: Store.db.chatConv || null, history: history().slice(-10).map(m => ({ who: m.who, text: m.text })) });
      if (res.conversation_id) Store.db.chatConv = res.conversation_id;   // the server keeps the conversation; identity comes from the session cookie, not guest_id
      if (res.action?.type === "add_to_cart") {
        res.action.items.forEach(it => Store.addToCart(it.id, it.qty));
        if (res.action.roomService) { Store.db.checkout = { mode: "Room Service", roomNo: "", table: "", chargeToRoom: true, notes: "" }; }
        UI.renderNav();
      }
      if (text === "Add the first one") { const prev = [...history()].reverse().find(m => m.cards?.length && m.cards[0].kind === "dish"); if (prev) { Store.addToCart(prev.cards[0].id); UI.renderNav(); res.reply = `Added ${Store.dish(prev.cards[0].id).name} to your cart.`; res.action = { type: "add_to_cart", items: [] }; res.cards = null; } }
      if (res.action?.type === "suggest_rooms" && res.action.check_in) { Store.db.draft = { ...(Store.db.draft || {}), checkIn: res.action.check_in, checkOut: res.action.check_out, guests: res.action.guests }; }   // the Book button opens with the dates the chat found free
      if (res.action?.type === "open_reservation") { Store.db.resDraft = { date: Store.util.iso(Store.util.today()), time: res.action.time, people: res.action.people, notes: "" }; }
      history().push({ who: "bot", text: res.reply, cards: res.cards || null, action: res.action || null, suggestions: res.suggestions }); Store.save();
      busy = false; draw(false);
      if (window.App.current === "/assistant" || window.App.current.startsWith("/cart")) { /* keep page */ }
    };
    form.onsubmit = e => { e.preventDefault(); send(input.value); };
    container.querySelector("[data-mic]").onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { UI.toast("Voice input isn't supported in this browser", "bad"); return; }
      try { const r = new SR(); r.lang = "en-US"; r.onresult = e => { input.value = e.results[0][0].transcript; send(input.value); }; r.onerror = () => UI.toast("Couldn't access the microphone", "bad"); r.start(); UI.toast("Listening…"); } catch (e) { UI.toast("Couldn't start voice input", "bad"); }
    };
    container.querySelector("[data-reset]").onclick = () => { Store.db.chat = []; Store.db.chatConv = null; Store.save(); draw(); };
    const cl = container.querySelector("[data-close]"); if (cl) cl.onclick = C.close;
    draw(); C._send = send;
    return { send, focus: () => input.focus() };
  };

  // ---------- floating button + popup ----------
  C.mountFab = () => {
    if (document.querySelector(".fab")) return;
    const fab = document.createElement("button"); fab.className = "fab"; fab.setAttribute("aria-label", "Open AI assistant");
    fab.innerHTML = `<span class="pulse"></span><i class="bi bi-chat-dots"></i>`; document.body.appendChild(fab);
    fab.onclick = () => document.querySelector(".chat-pop.floating") ? C.close() : C.open();
  };
  C.open = (prefill) => {
    if (window.App.current === "/assistant") return;
    let pop = document.querySelector(".chat-pop.floating");
    if (!pop) { pop = document.createElement("div"); pop.className = "chat-pop floating"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "AI assistant"); document.body.appendChild(pop); }
    const ctl = C.render(pop); ctl.focus(); document.querySelector(".fab").innerHTML = `<i class="bi bi-x-lg"></i>`;
    if (prefill) ctl.send(prefill);
  };
  C.close = () => { document.querySelector(".chat-pop.floating")?.remove(); const f = document.querySelector(".fab"); if (f) f.innerHTML = `<i class="bi bi-chat-dots"></i>`; };
  C.setFabVisible = v => { const f = document.querySelector(".fab"); if (f) f.style.display = v ? "" : "none"; if (!v) C.close(); };

  // ---------- full page ----------
  C.page = () => ({ title: "AI Assistant · Stay&Dine", html: `
    <header class="page-head"><div class="wrap"><div><div class="crumbs"><a href="#/">Home</a><i class="bi bi-chevron-right"></i>AI Assistant</div><h1>AI Assistant</h1>
      <p>One assistant for the hotel and the restaurant. It can act on your account, not just answer questions.</p></div></div></header>
    <section class="section-sm"><div class="wrap chat-page">
      <aside class="chat-side"><h3>What it can do</h3>
        <div class="cap"><i class="bi bi-door-open"></i><div><b>Book rooms</b><span>“A room for 2 guests, 3 nights”</span></div></div>
        <div class="cap"><i class="bi bi-cup-hot"></i><div><b>Order food</b><span>“Order 2 lava cakes to my room”</span></div></div>
        <div class="cap"><i class="bi bi-calendar-event"></i><div><b>Reserve tables</b><span>“Book a table for 4 at 8pm”</span></div></div>
        <div class="cap"><i class="bi bi-wallet2"></i><div><b>Check your bill</b><span>Room and restaurant charges together</span></div></div>
        <div class="cap" style="border:0"><i class="bi bi-info-circle"></i><div><b>Answer questions</b><span>Timings, Wi-Fi, parking, late check-out</span></div></div>
        <div class="note gold" style="margin-top:6px"><i class="bi bi-stars"></i><span>Connected to <b>POST /chat</b>. Running on the ${API.USE_BACKEND ? "Flask model" : "built-in demo model"}.</span></div></aside>
      <div class="chat-pop" id="chatpage"></div></div></section>`,
    mount(root) { C.close(); C.render(root.querySelector("#chatpage")).focus(); } });
})();
