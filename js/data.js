/* Stay&Dine — catalogue + seed data (stands in for the database until the Flask API is connected) */
(function () {
  const IMG = "assets/img/";

  const ROOMS = [
    { id: "deluxe-king", name: "Deluxe King", type: "Deluxe", bed: "1 King bed", size: 34, guests: 2, base: 189, floor: 4,
      img: IMG + "room_deluxe_king.jpg", gallery: ["room_deluxe_king", "room_heritage", "pool"],
      rating: 4.8, reviews: 214, amenities: ["wifi", "ac", "tv", "minibar", "coffee", "rain"],
      desc: "Our most-booked room. A calm, light-filled king room with a rain shower, blackout curtains and a work desk by the window." },
    { id: "twin-garden", name: "Twin Garden Room", type: "Standard", bed: "2 Single beds", size: 30, guests: 2, base: 149, floor: 2,
      img: IMG + "room_twin_garden.jpg", gallery: ["room_twin_garden", "room_ocean_king", "resto"],
      rating: 4.6, reviews: 168, amenities: ["wifi", "ac", "tv", "coffee"],
      desc: "Two comfortable singles overlooking the courtyard garden. Ideal for friends or colleagues travelling together." },
    { id: "ocean-king", name: "Ocean View King", type: "Deluxe", bed: "1 King bed", size: 38, guests: 2, base: 229, floor: 7,
      img: IMG + "room_ocean_king.jpg", gallery: ["room_ocean_king", "room_deluxe_king", "pool"],
      rating: 4.9, reviews: 132, amenities: ["wifi", "ac", "tv", "minibar", "coffee", "view", "bath"],
      desc: "Floor-to-ceiling windows facing the bay, a deep soaking tub and a reading chair made for slow mornings." },
    { id: "heritage", name: "Heritage Room", type: "Deluxe", bed: "1 King bed", size: 36, guests: 2, base: 209, floor: 5,
      img: IMG + "room_heritage.jpg", gallery: ["room_heritage", "room_signature_suite", "hero"],
      rating: 4.7, reviews: 96, amenities: ["wifi", "ac", "tv", "minibar", "coffee", "bath"],
      desc: "Hand-carved details, warm lamplight and a canopy-style bed. A nod to the building's original 1920s character." },
    { id: "exec-suite", name: "Executive Suite", type: "Suite", bed: "1 King bed + sofa bed", size: 62, guests: 3, base: 329, floor: 9,
      img: IMG + "room_exec_suite.jpg", gallery: ["room_exec_suite", "room_ocean_king", "hero"],
      rating: 4.9, reviews: 74, amenities: ["wifi", "ac", "tv", "minibar", "coffee", "view", "bath", "lounge"],
      desc: "A separate living room, dining table for four and executive lounge access with breakfast and evening drinks." },
    { id: "signature-suite", name: "Signature Suite", type: "Suite", bed: "1 King bed", size: 78, guests: 4, base: 449, floor: 12,
      img: IMG + "room_signature_suite.jpg", gallery: ["room_signature_suite", "room_exec_suite", "pool"],
      rating: 5.0, reviews: 41, amenities: ["wifi", "ac", "tv", "minibar", "coffee", "view", "bath", "lounge", "butler"],
      desc: "Our top-floor suite with a private terrace, butler service and in-suite dining from Stay&Dine Kitchen." }
  ];

  const AMENITIES = {
    wifi: ["bi-wifi", "Free high-speed Wi-Fi"], ac: ["bi-snow", "Climate control"], tv: ["bi-tv", "55\" smart TV"],
    minibar: ["bi-cup-straw", "Stocked minibar"], coffee: ["bi-cup-hot", "Espresso machine"], rain: ["bi-droplet", "Rain shower"],
    view: ["bi-water", "Sea view"], bath: ["bi-moisture", "Soaking tub"], lounge: ["bi-stars", "Executive lounge"], butler: ["bi-bell", "Butler service"]
  };

  const DISHES = [
    { id: "burrata", name: "Burrata & Heirloom Tomato", cat: "Starters", price: 12, img: "dish_burrata", veg: true, spicy: false, popular: true, rating: 4.8, prep: 8,
      desc: "Creamy burrata, heirloom tomatoes, basil oil and toasted sourdough." },
    { id: "soup", name: "Roasted Tomato Soup", cat: "Starters", price: 8, img: "dish_soup", veg: true, spicy: false, popular: false, rating: 4.5, prep: 6,
      desc: "Slow-roasted tomatoes, garlic and cream with a parmesan crisp." },
    { id: "prawns", name: "Chilli Garlic Prawns", cat: "Starters", price: 14, img: "dish_prawns", veg: false, spicy: true, popular: true, rating: 4.7, prep: 10,
      desc: "Tiger prawns grilled with chilli, garlic and lime butter." },
    { id: "garden-salad", name: "Garden Grain Bowl", cat: "Starters", price: 9, img: "dish_garden_salad", veg: true, spicy: false, popular: false, rating: 4.4, prep: 7,
      desc: "Farro, greens, cucumber, pickled onion and lemon-herb dressing." },
    { id: "steak", name: "Grilled Ribeye Steak", cat: "Main", price: 32, img: "dish_steak", veg: false, spicy: false, popular: true, rating: 4.9, prep: 22,
      desc: "300g grass-fed ribeye, charred greens and peppercorn jus." },
    { id: "salmon", name: "Cedar-Grilled Salmon", cat: "Main", price: 26, img: "dish_salmon", veg: false, spicy: false, popular: false, rating: 4.7, prep: 18,
      desc: "Atlantic salmon, crushed potatoes and dill beurre blanc." },
    { id: "tagliatelle", name: "Truffle Tagliatelle", cat: "Main", price: 21, img: "dish_tagliatelle", veg: true, spicy: false, popular: true, rating: 4.8, prep: 15,
      desc: "Fresh egg pasta, black truffle butter and aged parmesan." },
    { id: "curry", name: "Butter Chicken Curry", cat: "Main", price: 19, img: "dish_curry", veg: false, spicy: true, popular: true, rating: 4.8, prep: 16,
      desc: "Tandoor-roasted chicken in a rich tomato-butter sauce with saffron rice." },
    { id: "biryani", name: "Vegetable Biryani", cat: "Main", price: 16, img: "dish_biryani", veg: true, spicy: true, popular: false, rating: 4.5, prep: 18,
      desc: "Fragrant basmati layered with spiced vegetables, mint and fried onion." },
    { id: "burger", name: "Stay&Dine Wagyu Burger", cat: "Main", price: 22, img: "dish_burger", veg: false, spicy: false, popular: true, rating: 4.6, prep: 14,
      desc: "Wagyu patty, aged cheddar, caramelised onion and fries." },
    { id: "pizza", name: "Margherita Pizza", cat: "Main", price: 15, img: "dish_pizza", veg: true, spicy: false, popular: false, rating: 4.6, prep: 12,
      desc: "Wood-fired, San Marzano tomato, fior di latte and basil." },
    { id: "ramen", name: "Spicy Miso Ramen", cat: "Main", price: 18, img: "dish_ramen", veg: false, spicy: true, popular: false, rating: 4.6, prep: 14,
      desc: "Rich miso broth, chashu pork, soft egg and chilli oil." },
    { id: "lava-cake", name: "Chocolate Lava Cake", cat: "Desserts", price: 9, img: "dish_lava_cake", veg: true, spicy: false, popular: true, rating: 4.9, prep: 12,
      desc: "Warm molten centre, vanilla bean ice cream." },
    { id: "cheesecake", name: "Baked Lemon Cheesecake", cat: "Desserts", price: 8, img: "dish_cheesecake", veg: true, spicy: false, popular: false, rating: 4.6, prep: 4,
      desc: "New York-style cheesecake with lemon curd." },
    { id: "berry-cake", name: "Berry Pavlova Cake", cat: "Desserts", price: 10, img: "dish_berry_cake", veg: true, spicy: false, popular: false, rating: 4.5, prep: 5,
      desc: "Layers of meringue, cream and fresh berries." },
    { id: "latte", name: "Signature Latte", cat: "Drinks", price: 5, img: "dish_latte", veg: true, spicy: false, popular: true, rating: 4.7, prep: 4,
      desc: "Double shot espresso, steamed milk. Oat milk on request." },
    { id: "mocktail", name: "Citrus Garden Mocktail", cat: "Drinks", price: 7, img: "dish_mocktail", veg: true, spicy: false, popular: false, rating: 4.5, prep: 4,
      desc: "Orange, passion fruit, mint and sparkling water." },
    { id: "lavender", name: "Lavender Lemonade", cat: "Drinks", price: 6, img: "dish_lavender", veg: true, spicy: false, popular: false, rating: 4.4, prep: 3,
      desc: "House lavender syrup, fresh lemon, soda." }
  ].map(d => ({ ...d, img: IMG + d.img + ".jpg" }));

  // use = amount consumed per portion of each dish (for forecast-driven stock alerts)
  const INVENTORY = [
    { id: "ribeye", name: "Ribeye steak", unit: "portions", stock: 9, par: 30, use: 1, dishes: ["steak"] },
    { id: "salmon", name: "Salmon fillet", unit: "portions", stock: 26, par: 30, use: 1, dishes: ["salmon"] },
    { id: "chicken", name: "Chicken thigh", unit: "kg", stock: 11, par: 14, use: 0.25, dishes: ["curry"] },
    { id: "prawn", name: "Tiger prawns", unit: "kg", stock: 2.4, par: 8, use: 0.15, dishes: ["prawns"] },
    { id: "burrata", name: "Burrata", unit: "pieces", stock: 34, par: 40, use: 1, dishes: ["burrata"] },
    { id: "pasta", name: "Fresh tagliatelle", unit: "portions", stock: 44, par: 50, use: 1, dishes: ["tagliatelle"] },
    { id: "wagyu", name: "Wagyu patties", unit: "pieces", stock: 38, par: 40, use: 1, dishes: ["burger"] },
    { id: "basmati", name: "Basmati rice", unit: "kg", stock: 22, par: 15, use: 0.12, dishes: ["curry", "biryani"] },
    { id: "chocolate", name: "Dark chocolate", unit: "kg", stock: 1.6, par: 4, use: 0.05, dishes: ["lava-cake"] },
    { id: "cream-cheese", name: "Cream cheese", unit: "kg", stock: 5.5, par: 5, use: 0.08, dishes: ["cheesecake"] },
    { id: "milk", name: "Whole milk", unit: "L", stock: 30, par: 25, use: 0.2, dishes: ["latte"] },
    { id: "truffle", name: "Black truffle butter", unit: "kg", stock: 0.7, par: 1.5, use: 0.02, dishes: ["tagliatelle"] }
  ];

  const HOTEL = {
    name: "Stay&Dine", phone: "+1 (305) 555-0142", email: "hello@stayanddine.com",
    address: "1200 Ocean Drive, Miami Beach, FL 33139",
    checkIn: "3:00 PM", checkOut: "11:00 AM", restaurant: "7:00 AM – 11:00 PM", roomService: "24 hours",
    pool: "7:00 AM – 9:00 PM", gym: "Open 24 hours", breakfast: "7:00 – 10:30 AM", taxRate: 0.10, serviceRate: 0.05
  };

  window.SD_DATA = { ROOMS, AMENITIES, DISHES, INVENTORY, HOTEL };
})();
