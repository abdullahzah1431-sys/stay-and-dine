/* Stay&Dine — AI API layer.
   Every AI feature calls the Flask backend first (endpoints from the front-end guide).
   If the backend isn't running, a local model in this file answers instead, so the demo always works.
   Set API.USE_BACKEND = true and API.BASE to your Flask URL to use the real models. */
(function () {
  const { ROOMS, DISHES, HOTEL } = window.SD_DATA;
  const S = () => window.Store;

  const API = {
    BASE: "http://localhost:5000",
    USE_BACKEND: false,          // flip to true once Flask is running
    lastSource: "local model",

    async call(method, path, body, fallback, timeoutMs = 4000, ownServer = false) {
      // ownServer: also try the server that delivered this page while the connection check is still running (cold start)
      const base = this.USE_BACKEND ? this.BASE : ownServer && location.protocol.startsWith("http") ? location.origin : "";
      if (base) {
        try {
          const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
          const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
          clearTimeout(t);
          if (!res.ok) throw new Error("HTTP " + res.status);
          this.lastSource = "Flask API"; return await res.json();
        } catch (e) { console.warn("[Stay&Dine] backend unavailable, using local model:", path, e.message); }
      }
      this.lastSource = "local model";
      await new Promise(r => setTimeout(r, 350 + Math.random() * 350)); // realistic latency for the spinner
      return fallback();
    },

    // 2 · Sentiment analysis — POST /predict-sentiment
    predictSentiment(review) { return this.call("POST", "/predict-sentiment", { review }, () => Models.sentiment(review)); },
    // 3 · Dynamic pricing — POST /predict-price
    predictPrice(input) { return this.call("POST", "/predict-price", input, () => Models.price(input)); },
    // 4 · Cancellation prediction — POST /predict-cancellation
    predictCancellation(booking) { return this.call("POST", "/predict-cancellation", booking, () => Models.cancellation(booking)); },
    // 5 · Recommendations — GET /recommend?guest_id=
    recommend(guestId) { return this.call("GET", "/recommend?guest_id=" + encodeURIComponent(guestId || "anon") + "&hour=" + new Date().getHours(), null, () => Models.recommend(guestId)); },
    // 6 · Food demand forecast — GET /forecast-food
    forecastFood() { return this.call("GET", "/forecast-food", null, () => Models.forecast()); },
    // 1 · Chatbot — POST /chat
    chat(message, ctx) { return this.call("POST", "/chat", { message, ...ctx }, () => Models.chat(message, ctx), 30000, true); }
  };

  /* ---------------------------------------------------------------------------
     Local models (lightweight stand-ins that mirror each backend module's output)
     --------------------------------------------------------------------------- */
  const POS = { amazing: 2.2, excellent: 2.2, perfect: 2, loved: 2, love: 1.8, heavenly: 2, best: 1.8, great: 1.5, beautiful: 1.4, delicious: 1.8,
    friendly: 1.2, clean: 1, spotless: 1.4, comfortable: 1.1, lovely: 1.3, impressive: 1.4, smooth: 1, easy: 1, quick: 1, good: .9, nice: .9,
    wonderful: 1.9, fantastic: 2, helpful: 1.2, recommend: 1.2, relaxing: 1.2, superb: 2, tasty: 1.3, fresh: .8, again: .6, enjoyed: 1.4, happy: 1.3 };
  const NEG = { disappointed: -2.2, disappointing: -2, rude: -2.2, noisy: -1.4, dirty: -2, cold: -1.2, overcooked: -1.5, slow: -1.1, long: -.7,
    wrong: -1.4, bad: -1.6, terrible: -2.4, awful: -2.4, worst: -2.5, broken: -1.6, smell: -1.4, expensive: -1, overpriced: -1.5, poor: -1.6,
    unhelpful: -1.6, late: -1, waited: -.8, wait: -.5, never: -1, mediocre: -1.2, bland: -1.2, uncomfortable: -1.5, problem: -1.2, issue: -1, expected: -.6, horrible: -2.4 };
  const NEGATORS = ["not", "no", "never", "n't", "hardly", "wasn't", "isn't", "didn't"];

  const Models = {
    sentiment(text) {
      const words = String(text).toLowerCase().replace(/[^a-z'\s-]/g, " ").split(/\s+/).filter(Boolean);
      let score = 0, hits = 0;
      words.forEach((w, i) => {
        let v = POS[w] ?? NEG[w]; if (v === undefined) return;
        const prev = words.slice(Math.max(0, i - 3), i);
        if (prev.some(p => NEGATORS.includes(p) || p.endsWith("n't"))) v = -v * .8;
        score += v; hits++;
      });
      const intensity = Math.abs(score) / Math.max(1, Math.sqrt(hits + 1));
      const label = score >= 0 ? "Positive" : "Negative";
      const confidence = hits === 0 ? .55 : Math.min(.98, .58 + intensity * .17);
      return { label, confidence: +confidence.toFixed(2), score: +score.toFixed(2) };
    },

    price({ room_type, date, occupancy }) {
      const r = ROOMS.find(x => x.id === room_type) || ROOMS[0];
      const d = date ? new Date(String(date).length === 10 ? date + "T12:00:00" : date) : new Date();
      const dow = d.getDay(), month = d.getMonth(), wk = dow === 5 || dow === 6;
      const ds = d.toISOString().slice(0, 10);
      // projected occupancy for that night: live figure for today, otherwise baseline + weekend + bookings already on the books
      let occ = occupancy;
      if (occ == null) {
        const db = S().db, isToday = ds === new Date().toISOString().slice(0, 10);
        const onBooks = db.bookings.filter(b => b.status !== "Cancelled" && b.checkIn <= ds && b.checkOut > ds).length;
        occ = isToday ? db.history.at(-1).occupancy : Math.min(.97, .56 + (wk ? .17 : 0) + onBooks * .012);
      }
      const factors = []; let p = r.base;
      const add = (label, f) => { if (Math.abs(f - 1) >= .005) { factors.push({ factor: label, effect: Math.round((f - 1) * 100) }); p *= f; } };
      add(`Occupancy ${Math.round(occ * 100)}%`, 1 + (occ - .65) * .8);
      if (wk) add("Weekend demand", 1.1);
      add([1, 2, 3, 11].includes(month) || month === 0 ? "Peak season" : "Shoulder season", [1.1, 1.12, 1.15, 1.05, .96, .92, .95, .96, .9, .98, 1.03, 1.14][month]);
      const typeF = r.type === "Suite" ? (wk ? 1.06 : .93) : r.type === "Standard" ? (wk ? 1.03 : .98) : 1.03;
      add(r.type === "Suite" ? (wk ? "Suite weekend demand" : "Suites soft midweek") : r.type === "Standard" ? "Value-room demand" : "Deluxe demand", typeF);
      if (r.amenities.includes("view")) add("Sea-view premium", 1.05);
      const h = [...ds].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997; // local demand index for the date
      add(h > .7 ? "Local events nearby" : h < .25 ? "Quiet week in the area" : "Normal local demand", h > .7 ? 1.06 : h < .25 ? .96 : 1);
      const leadDays = Math.round((d - new Date()) / 864e5);
      if (leadDays <= 2) add("Last-minute booking", 1.04); else if (leadDays > 45) add("Early booking", .95);
      const suggested = Math.round(p / 5) * 5 - 1;
      return { room_type: r.id, base: r.base, occupancy: +occ.toFixed(2), suggested_price: suggested, factors };
    },

    cancellation(b) {
      const lead = Math.max(0, Math.round((new Date(b.checkIn) - new Date(b.created || Date.now())) / 864e5));
      const n = Math.max(1, Math.round((new Date(b.checkOut) - new Date(b.checkIn)) / 864e5));
      let z = -2.1 + lead * .022 + (n >= 4 ? .45 : 0) + (b.requests ? -.6 : 0) + (b.deposit ? -.9 : .35) + (b.rate > 300 ? .25 : 0) + (b.guests >= 3 ? -.2 : 0);
      const p = 1 / (1 + Math.exp(-z));
      const level = p >= .5 ? "High" : p >= .25 ? "Medium" : "Low";
      const reasons = [];
      if (lead > 45) reasons.push(`Booked ${lead} days ahead`);
      if (!b.deposit) reasons.push("No deposit");
      if (n >= 4) reasons.push(`${n}-night stay`);
      if (b.requests) reasons.push("Has special requests (lowers risk)");
      return { level, probability: +p.toFixed(2), reasons };
    },

    recommend(guestId) {
      const db = S().db, hour = new Date().getHours();
      const past = db.orders.filter(o => o.userId === guestId).flatMap(o => o.items.map(i => i.id));
      const favs = db.favorites[guestId] || [];
      const pastDishes = past.map(id => DISHES.find(d => d.id === id)).filter(Boolean);
      const likesVeg = pastDishes.length && pastDishes.filter(d => d.veg).length / pastDishes.length > .6;
      const likesSpicy = pastDishes.some(d => d.spicy);
      const daypart = hour < 11 ? "breakfast" : hour < 16 ? "lunch" : hour < 22 ? "dinner" : "late";
      const scored = DISHES.map(d => {
        let s = d.rating * 2 + (d.popular ? 1.5 : 0), why = d.popular ? "Popular with guests this week" : `Rated ${d.rating} by diners`;
        if (favs.includes(d.id)) { s += 3; why = "One of your favourites"; }
        if (past.includes(d.id)) { s += 1.5; why = "You ordered this before"; }
        const catBoost = { breakfast: { Drinks: 3, Starters: 1 }, lunch: { Main: 2, Starters: 1.5 }, dinner: { Main: 2.5, Desserts: 1.2 }, late: { Desserts: 2.5, Drinks: 1.5 } }[daypart];
        if (catBoost[d.cat]) { s += catBoost[d.cat]; if (!favs.includes(d.id) && !past.includes(d.id)) why = { breakfast: "Great for the morning", lunch: "A lunchtime favourite", dinner: "Chef's pick for dinner", late: "Perfect late-night treat" }[daypart]; }
        if (likesVeg && d.veg) { s += 1.5; why = "Matches your vegetarian picks"; }
        if (likesSpicy && d.spicy) { s += 1; why = "You like a bit of heat"; }
        return { type: "dish", id: d.id, score: +s.toFixed(2), reason: why };
      }).sort((a, b) => b.score - a.score);
      const stay = S().activeStay(guestId);
      const rooms = ROOMS.map(r => {
        let s = r.rating * 2, why = `Rated ${r.rating} by ${r.reviews} guests`;
        if (stay && r.id === stay.roomId) { s -= 3; }
        if (r.type === "Suite") { s += .8; why = "Upgrade pick for longer stays"; }
        if (r.amenities.includes("view")) { s += 1; why = "Guests love the sea view"; }
        return { type: "room", id: r.id, score: +s.toFixed(2), reason: why };
      }).sort((a, b) => b.score - a.score);
      return { guest_id: guestId, daypart, dishes: scored.slice(0, 8), rooms: rooms.slice(0, 3) };
    },

    forecast() {
      const sales = S().db.sales, tomorrow = new Date(Date.now() + 864e5), dow = tomorrow.getDay(), wk = dow === 5 || dow === 6;
      const out = DISHES.map(d => {
        const s = sales[d.id] || [0]; const last7 = s.slice(-7);
        const avg = last7.reduce((a, b) => a + b, 0) / last7.length;
        const trend = (s.slice(-7).reduce((a, b) => a + b, 0) - s.slice(0, 7).reduce((a, b) => a + b, 0)) / 7;
        const expected = Math.max(1, Math.round((avg + trend * .3) * (wk ? 1.25 : .95)));
        return { dish_id: d.id, name: d.name, category: d.cat, last_7_avg: +avg.toFixed(1), expected_portions: expected, low: Math.round(expected * .85), high: Math.round(expected * 1.15) };
      }).sort((a, b) => b.expected_portions - a.expected_portions);
      return { date: tomorrow.toISOString().slice(0, 10), weekend: wk, forecast: out };
    },

    chat(message, ctx = {}) {
      const m = String(message).toLowerCase().trim();
      const user = S().user(); const stay = user ? S().activeStay(user.id) : null;
      const has = (...w) => w.some(x => m.includes(x));
      const qtyWord = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5 };
      // order intent: "order 2 lava cakes", "add a latte"
      const found = DISHES.filter(d => {
        const keys = [d.name.toLowerCase(), d.id.replace("-", " "), ...d.name.toLowerCase().split(" ").filter(w => w.length > 4 && !["roasted", "grilled", "signature", "garden", "stay&dine"].includes(w))];
        return keys.some(k => m.includes(k));
      });
      if (found.length && has("order", "add", "get me", "i want", "i'd like", "bring", "send", "craving")) {
        const qm = m.match(/(\d+|one|two|three|four|five|an?)\s+(?:x\s+)?[a-z]/); const q = qm ? (+qm[1] || qtyWord[qm[1]] || 1) : 1;
        const toRoom = has("room", "to my room", "upstairs");
        return { reply: `Added ${found.map(d => `${found.length === 1 ? q + "× " : ""}${d.name}`).join(" and ")} to your cart.${toRoom ? (stay ? ` I'll set delivery to Room ${stay.roomNo} and charge it to your room bill.` : " Room service needs an active stay, so sign in or book a room first.") : ""}`,
          action: { type: "add_to_cart", items: found.map(d => ({ id: d.id, qty: found.length === 1 ? q : 1 })), roomService: toRoom && !!stay },
          suggestions: ["View cart", "Recommend a dessert", "Check my bill"] };
      }
      if (has("book a room", "book room", "booking", "reserve a room", "stay", "available room", "rooms available", "suite", "room for", "kamra", "kamre", "room chahiye", "room chahye", "room book")) {
        const g = +(m.match(/(\d+)\s*(guest|people|person|adult|log|banday|bande|afraad)/)?.[1] || 2);
        const nm = +(m.match(/(\d+)\s*(night|raat|din)/)?.[1] || 2);
        const opts = ROOMS.filter(r => r.guests >= g).sort((a, b) => S().roomPrice(a) - S().roomPrice(b)).slice(0, 3);
        return { reply: `Here are the best rooms for ${g} guest${g > 1 ? "s" : ""}, ${nm} night${nm > 1 ? "s" : ""}. Prices are tonight's rates, reviewed by our AI pricing model.`,
          cards: opts.map(r => ({ kind: "room", id: r.id })), action: { type: "suggest_rooms", guests: g, nights: nm }, suggestions: ["Which has a sea view?", "Order food", "Hotel timings"] };
      }
      if (has("reserve a table", "table", "dinner reservation", "book a table")) {
        const p = +(m.match(/(\d+)\s*(people|guests|persons|pax)/)?.[1] || 2);
        const tm = m.match(/(\d{1,2})(?::(\d{2}))?\s*(pm|am)?/);
        let time = "19:30"; if (tm && (tm[3] || has(" at "))) { let h = +tm[1]; if (tm[3] === "pm" && h < 12) h += 12; time = String(h).padStart(2, "0") + ":" + (tm[2] || "00"); }
        return { reply: `I can hold a table for ${p} at ${time}. Confirm it on the reservation page and I'll keep the details filled in.`, action: { type: "open_reservation", people: p, time }, suggestions: ["Show the menu", "Check my bill"] };
      }
      if (has("bill", "invoice", "charges", "how much do i owe", "total")) {
        if (!user) return { reply: "Your bill is private, so please sign in first. Once you're in, I'll show room and restaurant charges together.", action: { type: "login" }, suggestions: ["Book a room", "Order food"] };
        const b = S().bill(user.id);
        return { reply: `Here's your combined bill so far:\n• Room charges: $${b.rooms.toFixed(2)}\n• Restaurant: $${b.food.toFixed(2)}\n• Service and taxes: $${(b.service + b.tax).toFixed(2)}\nTotal due: $${b.total.toFixed(2)}`, action: { type: "open_bill" }, suggestions: ["Open my bill", "Order food"] };
      }
      if (has("recommend", "suggest", "what should i eat", "hungry", "bhook", "bhuk", "dessert", "what's good", "whats good", "vegetarian", "veg", "spicy")) {
        let list = Models.recommend(user?.id || "anon").dishes.map(x => DISHES.find(d => d.id === x.id));
        if (has("dessert", "sweet")) list = DISHES.filter(d => d.cat === "Desserts").sort((a, b) => b.rating - a.rating);
        if (has("vegetarian", "veg")) list = list.filter(d => d.veg);
        if (has("spicy")) list = DISHES.filter(d => d.spicy);
        if (has("drink", "coffee")) list = DISHES.filter(d => d.cat === "Drinks");
        list = list.slice(0, 3);
        return { reply: `Based on ${user ? "your past orders and " : ""}the time of day, I'd go for:`, cards: list.map(d => ({ kind: "dish", id: d.id })), suggestions: ["Add the first one", "Book a table"] };
      }
      if (has("timing", "time", "hours", "open", "check-in", "check in", "checkout", "check-out", "check out", "breakfast", "pool", "gym")) {
        return { reply: `Hotel timings:\n• Check-in from ${HOTEL.checkIn}, check-out by ${HOTEL.checkOut}\n• Breakfast ${HOTEL.breakfast}\n• Restaurant ${HOTEL.restaurant}\n• Room service ${HOTEL.roomService}\n• Pool ${HOTEL.pool}\n• Gym ${HOTEL.gym}`, suggestions: ["Book a room", "Order food", "Late check-out?"] };
      }
      if (has("late check", "late checkout")) return { reply: "Late check-out until 2:00 PM is usually possible for $40, depending on occupancy. I've noted your request for the front desk." + (stay ? ` (Room ${stay.roomNo})` : ""), suggestions: ["Check my bill", "Hotel timings"] };
      if (has("wifi", "wi-fi", "internet", "password")) return { reply: "Wi-Fi is free throughout the hotel. Network: StayDine-Guest. Your password is your room number plus your last name, e.g. 712ahmed.", suggestions: ["Hotel timings", "Order food"] };
      if (has("parking", "airport", "taxi", "pickup")) return { reply: "Valet parking is $35 per night. Airport transfers from MIA take about 25 minutes and cost $65 each way. I can add a pickup note to your booking.", suggestions: ["Book a room", "Hotel timings"] };
      if (has("menu", "food", "order", "eat", "restaurant", "khana", "khaana")) return { reply: "Stay&Dine Kitchen is open 7:00 AM – 11:00 PM, with room service 24 hours. Would you like to browse the menu, or tell me what you feel like and I'll add it to your cart?", action: { type: "open_menu" }, suggestions: ["Recommend something", "Order a latte to my room", "Book a table for 2 at 8pm"] };
      const talk = Models.smallTalk(m, user ? user.name.split(" ")[0] : "");
      if (talk) return talk;
      if (Models.urdu(m)) return { reply: "Maaf kijiye, main poori tarah samajh nahi saka. Main rooms, khana order karne, table booking, aap ke bill aur hotel ki maloomat mein madad kar sakta hoon. Jaise likhein: “2 raat ke liye kamra chahiye” ya “khane mein kya acha hai?”", suggestions: ["Book a room", "Order food", "Check my bill", "Hotel timings"] };
      return { reply: "Sorry, I didn't quite catch that. I'm the hotel's concierge, so I'm best with rooms, food orders, table bookings, your bill and hotel information. You could try “Book a room for 2 nights” or “What's good for dinner?”", suggestions: ["Book a room", "Order food", "Check my bill", "Hotel timings"] };
    },

    // Roman Urdu / Hindi? (two or more common words, e.g. "kya haal hai", "mein boht thaka hn")
    urdu(m) {
      const W = ["kya", "kia", "hai", "hain", "hein", "hy", "ho", "hoon", "hun", "hn", "mein", "mai", "mujhe", "mujhy", "aap", "ap", "tum", "nahi", "nahin", "kaise", "kese", "kaisay", "acha", "achha", "theek", "thik", "boht", "bohat", "bahut", "yar", "yaar", "chahiye", "chahye", "karo", "kar", "dein", "ka", "ki", "ke", "ko", "se", "haal", "shukriya", "salam", "khana", "kamra", "raat", "hova", "hua", "gaya", "gya", "raha", "rha", "bhai", "jee", "ji"];
      return String(m).toLowerCase().split(/[^a-z]+/).filter(w => W.includes(w)).length >= 2 || /\b(assalam|salam|aoa|shukriya|kya haal|kia haal|kaise ho|kese ho|khuda hafiz|allah hafiz)\b/.test(m);
    },

    // greetings, "how are you", feelings, thanks and goodbyes, in English or Roman Urdu; answers point to real hotel services
    smallTalk(m, first) {
      const u = Models.urdu(m), w = re => re.test(m), name = first ? " " + first : "";
      const Q = ["Book a room", "Order food", "Check my bill", "Hotel timings"];
      if (w(/\b(kya|kia) ?haal|\bhaal ?chaal|\b(kaise|kese|kaisay|kaisy) (ho|hain|hein|hai)|\bhow are (you|u)\b|\bhow r u\b|\bhow('?s| is) it going|\bwhat'?s up\b/))
        return { reply: u ? `Main bilkul theek hoon${name}, shukriya poochne ka! Aap sunaein, aaj main aap ki kya madad karoon? Kamra book karna ho, khana mangwana ho ya table reserve karna ho, bata dein.` : `I'm doing well${name}, thanks for asking! How can I make your day easier: a room, something to eat, or a table for later?`, suggestions: Q };
      if (w(/\b(thak|thaka|thaki|thakan|thakawat|tired|exhausted|sleepy|neend)/))
        return { reply: u ? `Oh, lagta hai aaj ka din lamba tha. Aaram zaroori hai! Main aaj raat ke liye aaram-deh kamra dhoond sakta hoon, ya room service (${HOTEL.roomService}) se kuch garam mangwa sakta hoon. Pool ${HOTEL.pool} khula hai agar thora relax karna ho.` : `Sounds like a long day. Let's get you some rest: I can find you a comfortable room for tonight, or send something warm with room service (${HOTEL.roomService}). The pool is open ${HOTEL.pool} if you'd like to unwind.`, suggestions: ["Book a room", "Recommend something", "Hotel timings"] };
      if (w(/\b(udaas|udas|sad|bored|bore|stressed|pareshan|tension)\b/))
        return { reply: u ? `Afsos hua sun kar. Thora sa break le lein: hamara pool ${HOTEL.pool} aur gym ${HOTEL.gym} khula hai, aur kitchen se koi meetha mangwa sakte hain. Kahein to main kuch suggest karoon?` : `Sorry to hear that. A small treat might help: the pool is open ${HOTEL.pool}, the gym ${HOTEL.gym}, and our kitchen does a great dessert. Shall I suggest something?`, suggestions: ["Recommend a dessert", "Hotel timings", "Book a room"] };
      if (w(/\b(assalam|salam|aoa|hello|hi|hey|hiya|good (morning|afternoon|evening))\b/))
        return { reply: u ? `Wa alaikum assalam${name}! Stay&Dine mein khush aamdeed. Main kamra book karne, khana order karne, table reserve karne aur aap ka bill dikhane mein madad kar sakta hoon. Bataiye kya karna hai?` : `Hello${name}! Welcome to Stay&Dine. I can book rooms, order food to your room or table, reserve a table, and show your bill. What would you like to do?`, suggestions: Q };
      if (w(/\b(thank|thanks|thx|shukriya|shukria|meherbani|jazakallah)/))
        return { reply: u ? "Koi baat nahi! Kuch aur chahiye ho to bata dein. Enjoy your stay!" : "You're welcome! Let me know if there's anything else. Enjoy your stay!", suggestions: ["Order food", "Hotel timings"] };
      if (w(/\b(bye|goodbye|good night|khuda hafiz|allah hafiz|see you)\b/))
        return { reply: u ? "Allah hafiz! Jab bhi zaroorat ho, main yahin hoon." : "Goodbye! I'm here whenever you need anything.", suggestions: Q };
      if (w(/\b(who are you|what are you|are you (a )?(bot|human|robot|ai)|(aap|tum|ap) (kon|kaun) (ho|hain|hein))/))
        return { reply: u ? "Main Stay&Dine ka AI concierge hoon. Main rooms, khane ke order, table booking aur bill mein madad karta hoon." : "I'm the Stay&Dine AI concierge. I help with rooms, food orders, table bookings and your bill.", suggestions: Q };
      if (w(/^(ok|okay|k|acha|achha|theek|thik|theek hai|thik hai|cool|great|nice|fine)[.! ]*$/))
        return { reply: u ? "Theek hai! Aur kuch chahiye to bata dein." : "Great! Anything else I can help with?", suggestions: Q };
      return null;
    }
  };

  window.API = API; window.Models = Models;
})();
