/* Stay&Dine — applies the staff console's settings to the shared AI layer and guest site.
   Loaded after api.js so every page (guest and staff) runs with the same configuration. */
(function () {
  const S = () => Store.db.settings;

  const Config = window.Config = {
    feature: k => S().features[k] !== false,
    // reservation time slots from the restaurant's lunch and dinner service windows
    slots() {
      const r = S().restaurant, step = Math.max(15, +r.slotMinutes || 30), out = [];
      const toMin = t => { const [h, m] = t.trim().split(":").map(Number); return h * 60 + (m || 0); };
      [r.lunch, r.dinner].forEach(w => { const [a, b] = String(w || "").split(/[–-]/); if (!a || !b) return; for (let t = toMin(a); t <= toMin(b) - 60; t += step) out.push(String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0")); });
      return out.length ? out : ["19:00", "19:30", "20:00"];
    },
    apply() {
      const ai = S().ai;
      API.BASE = ai.baseUrl || API.BASE;
      API.USE_BACKEND = !!ai.backend;
    }
  };

  // ---- dynamic pricing guardrails: keep AI suggestions inside the floor/ceiling set by management ----
  // applied to the local model AND to answers from the Flask backend (idempotent, so applying twice is harmless)
  const guardPrice = p => {
    const ai = S().ai;
    const lo = Math.round(p.base * (1 - (ai.floor ?? 100) / 100)), hi = Math.round(p.base * (1 + (ai.ceiling ?? 100) / 100));
    if (p.suggested_price < lo) { p.factors.push({ factor: `Floor −${ai.floor}%`, effect: 0 }); p.suggested_price = lo; p.clamped = "floor"; }
    if (p.suggested_price > hi) { p.factors.push({ factor: `Ceiling +${ai.ceiling}%`, effect: 0 }); p.suggested_price = hi; p.clamped = "ceiling"; }
    return p;
  };
  const basePrice = Models.price.bind(Models);
  Models.price = input => guardPrice(basePrice(input));
  const apiPrice = API.predictPrice.bind(API);
  API.predictPrice = async input => guardPrice(await apiPrice(input));

  // ---- cancellation thresholds (also applied to backend answers) ----
  const level = r => { const ai = S().ai, p = r.probability; r.level = p >= (ai.highRisk ?? 50) / 100 ? "High" : p >= (ai.mediumRisk ?? 25) / 100 ? "Medium" : "Low"; return r; };
  const baseCancel = Models.cancellation.bind(Models);
  Models.cancellation = b => level(baseCancel(b));
  const apiCancel = API.predictCancellation.bind(API);
  API.predictCancellation = async b => level(await apiCancel(b));

  // ---- chatbot: staff-written answers first, then hotel facts from settings ----
  const baseChat = Models.chat.bind(Models);
  Models.chat = (message, ctx) => {
    const m = String(message).toLowerCase();
    const hit = (Store.db.kb || []).find(k => k.on !== false && k.keys.split(",").map(x => x.trim().toLowerCase()).filter(Boolean).some(x => m.includes(x)));
    if (hit) return { reply: hit.answer, suggestions: ["Hotel timings", "Order food", "Book a room"] };
    if (!Config.feature("reservations") && /table|reserv/.test(m) && !/room/.test(m)) return { reply: "Table reservations are paused right now, but walk-ins are welcome. You can still order to your room or take away.", suggestions: ["Show the menu", "Hotel timings"] };
    const r = baseChat(message, ctx);
    if (/late check/.test(m)) r.reply = r.reply.replace(/\$\d+/, "$" + (Store.db.catalog.hotel.lateCheckoutFee ?? 40));
    return r;
  };

  Config.apply();
})();
