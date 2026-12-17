/**
 * A local simulator of Swiggy's Food MCP, for when the real server can't be used. Follows the
 * documented contract (OAuth discovery + DCR + PKCE, stateless JSON-RPC at /food, the tool names,
 * arguments and response shapes from mcp.swiggy.com/builders/docs/reference/food).
 *
 * The restaurants, dishes, prices and coupons below are INVENTED, not Swiggy data.
 * `npm run sim` labels every call "simulated" on the MCP rail and says so on the end card.
 * `npm run dev:mock` is the same server for UI work (rail tag "dev mock").
 */
import http from "node:http";
import crypto from "node:crypto";

type Dish = { id: string; name: string; price: number; veg: boolean; desc: string; best?: boolean; rating?: string; img?: string };
type Rest = {
  id: string;
  name: string;
  cuisines: string[];
  rating: number;
  ratings: string;
  cost: string;
  area: string;
  km: number;
  eta: number;
  veg?: boolean;
  offer?: string;
  tags: string[];
  menu: Record<string, Dish[]>;
};

const R: Rest[] = [
  {
    id: "4871001", name: "Kesariya Thali Kitchen", cuisines: ["Gujarati", "Thali", "North Indian"], rating: 4.4, ratings: "2.1K+", cost: "₹300 for two",
    area: "Sector 21", km: 9.8, eta: 32, offer: "ITEMS AT ₹129", tags: ["thali", "north indian", "gujarati", "healthy"],
    menu: {
      Recommended: [
        { id: "62001011", name: "Gujarati Mini Thali", price: 149, veg: true, best: true, rating: "4.5", desc: "2 sabzi, dal, kadhi, 3 rotli, rice, papad and a sweet." },
        { id: "62001012", name: "Rajma Chawal Bowl", price: 129, veg: true, rating: "4.3", desc: "Slow-cooked Punjabi rajma over steamed jeera rice." },
        { id: "62001013", name: "Dal Khichdi with Kadhi", price: 119, veg: true, rating: "4.4", desc: "Comforting moong dal khichdi with ghee and Gujarati kadhi." },
      ],
      Thalis: [
        { id: "62001014", name: "Full Gujarati Thali", price: 219, veg: true, desc: "Unlimited-style thali for one: farsan, 3 sabzi, dal, kadhi, rice, rotli, sweet." },
        { id: "62001015", name: "Punjabi Thali", price: 199, veg: true, desc: "Paneer butter masala, dal makhani, jeera rice, 2 butter roti, salad." },
      ],
      "Rice & Dal": [
        { id: "62001016", name: "Dal Fry Rice", price: 109, veg: true, desc: "Tadka dal with steamed rice and pickle." },
        { id: "62001017", name: "Masala Khichdi", price: 125, veg: true, desc: "Vegetable khichdi, light and lightly spiced." },
      ],
    },
  },
  {
    id: "4871002", name: "Nawabi Dum Biryani", cuisines: ["Biryani", "Mughlai", "North Indian"], rating: 4.3, ratings: "5K+", cost: "₹400 for two",
    area: "Kudasan", km: 11.2, eta: 38, offer: "50% OFF UPTO ₹100", tags: ["biryani", "north indian", "mughlai"],
    menu: {
      Recommended: [
        { id: "62001021", name: "Chicken Dum Biryani", price: 149, veg: false, best: true, rating: "4.4", desc: "Hyderabadi-style dum biryani with raita and salan." },
        { id: "62001022", name: "Veg Dum Biryani", price: 139, veg: true, rating: "4.1", desc: "Basmati, seasonal vegetables, saffron and fried onions." },
        { id: "62001023", name: "Paneer Tikka Biryani", price: 159, veg: true, rating: "4.2", desc: "Smoky paneer tikka layered with biryani rice." },
      ],
      "Biryani for two": [
        { id: "62001024", name: "Chicken Biryani Family Pack", price: 289, veg: false, desc: "Serves 2. With 2 raita and salan." },
        { id: "62001025", name: "Egg Biryani", price: 129, veg: false, desc: "Two boiled eggs, masala, dum rice." },
      ],
      Curries: [
        { id: "62001026", name: "Butter Chicken + 2 Roti", price: 189, veg: false, best: true, desc: "Creamy tomato gravy, tandoori chicken, butter roti." },
        { id: "62001027", name: "Paneer Butter Masala + 2 Roti", price: 169, veg: true, desc: "Mild, rich and buttery." },
      ],
    },
  },
  {
    id: "4871003", name: "Udupi Banana Leaf", cuisines: ["South Indian", "Healthy Food"], rating: 4.5, ratings: "3.4K+", cost: "₹200 for two",
    area: "Infocity", km: 8.1, eta: 28, offer: "₹99 DEALS", veg: true, tags: ["south indian", "healthy", "dosa"],
    menu: {
      Recommended: [
        { id: "62001031", name: "Masala Dosa", price: 99, veg: true, best: true, rating: "4.6", desc: "Crisp dosa with potato masala, sambar and two chutneys." },
        { id: "62001032", name: "Idli Vada Combo", price: 89, veg: true, rating: "4.4", desc: "2 idli, 1 medu vada, sambar, chutney." },
        { id: "62001033", name: "Curd Rice", price: 79, veg: true, rating: "4.3", desc: "Light, cooling curd rice with tempering." },
      ],
      Dosas: [
        { id: "62001034", name: "Mysore Masala Dosa", price: 119, veg: true, desc: "Spicy red chutney smeared dosa." },
        { id: "62001035", name: "Paneer Dosa", price: 129, veg: true, desc: "Stuffed with spiced paneer bhurji." },
      ],
      Meals: [{ id: "62001036", name: "South Indian Meals", price: 149, veg: true, desc: "Rice, sambar, rasam, poriyal, curd, papad." }],
    },
  },
  {
    id: "4871004", name: "Wok & Roll Express", cuisines: ["Chinese", "Asian"], rating: 4.1, ratings: "1.8K+", cost: "₹350 for two",
    area: "Raysan", km: 10.4, eta: 35, offer: "FLAT ₹50 OFF", tags: ["chinese", "rolls", "schezwan"],
    menu: {
      Recommended: [
        { id: "62001041", name: "Chilli Paneer Dry", price: 149, veg: true, best: true, rating: "4.3", desc: "Wok-tossed paneer, peppers, spicy chilli sauce." },
        { id: "62001042", name: "Schezwan Fried Rice", price: 129, veg: true, rating: "4.1", desc: "Fiery schezwan sauce, vegetables, spring onion." },
        { id: "62001043", name: "Chilli Chicken Gravy + Rice", price: 179, veg: false, rating: "4.2", desc: "Combo with steamed rice." },
      ],
      Noodles: [
        { id: "62001044", name: "Veg Hakka Noodles", price: 119, veg: true, desc: "Classic street-style hakka noodles." },
        { id: "62001045", name: "Schezwan Noodles", price: 129, veg: true, desc: "Spicy schezwan noodles with vegetables." },
      ],
      Rolls: [{ id: "62001046", name: "Spring Roll (4 pcs)", price: 99, veg: true, desc: "Crispy vegetable spring rolls." }],
    },
  },
  {
    id: "4871005", name: "Greenbowl Kitchen", cuisines: ["Healthy Food", "Salads", "Bowls"], rating: 4.6, ratings: "900+", cost: "₹350 for two",
    area: "Sargasan", km: 9.2, eta: 41, veg: true, tags: ["healthy", "salad", "bowl"],
    menu: {
      Recommended: [
        { id: "62001051", name: "Paneer Protein Bowl", price: 179, veg: true, best: true, rating: "4.6", desc: "Grilled paneer, quinoa, chickpeas, greens, mint dressing." },
        { id: "62001052", name: "Rajma Rice Bowl", price: 149, veg: true, rating: "4.4", desc: "EatRight: rajma, brown rice, salad." },
        { id: "62001053", name: "Greek Salad", price: 159, veg: true, rating: "4.5", desc: "Cucumber, olives, feta-style paneer, oregano." },
      ],
      "Light meals": [{ id: "62001054", name: "Moong Dal Khichdi Bowl", price: 119, veg: true, desc: "Light, high-protein moong dal khichdi." }],
    },
  },
  {
    id: "4871006", name: "Pind Da Dhaba", cuisines: ["North Indian", "Punjabi", "Thali"], rating: 4.2, ratings: "2.7K+", cost: "₹350 for two",
    area: "Koba", km: 12.5, eta: 44, tags: ["north indian", "thali", "biryani", "punjabi"],
    menu: {
      Recommended: [
        { id: "62001061", name: "Chole Bhature", price: 129, veg: true, best: true, rating: "4.4", desc: "2 bhature, spicy Amritsari chole, pickle, onion." },
        { id: "62001062", name: "Dal Makhani + Jeera Rice", price: 149, veg: true, rating: "4.3", desc: "Overnight-cooked dal makhani with jeera rice." },
        { id: "62001063", name: "Veg Pulao with Raita", price: 139, veg: true, rating: "4.0", desc: "Fragrant vegetable pulao." },
      ],
      Mains: [
        { id: "62001064", name: "Kadai Paneer + 2 Roti", price: 169, veg: true, desc: "Peppers, onions, kadai masala." },
        { id: "62001065", name: "Chicken Curry + Rice", price: 179, veg: false, desc: "Home-style chicken curry with rice." },
      ],
    },
  },
  {
    id: "4871007", name: "Roll Junction", cuisines: ["Rolls", "Wraps", "Fast Food"], rating: 4.0, ratings: "1.2K+", cost: "₹250 for two",
    area: "PDEU Road", km: 7.4, eta: 30, offer: "ITEMS AT ₹99", tags: ["rolls", "wraps", "paneer roll"],
    menu: {
      Recommended: [
        { id: "62001071", name: "Paneer Tikka Roll", price: 129, veg: true, best: true, rating: "4.2", desc: "Tandoori paneer, onions, mint mayo in a rumali." },
        { id: "62001072", name: "Chicken Kathi Roll", price: 139, veg: false, rating: "4.3", desc: "Kolkata-style egg paratha roll with chicken tikka." },
        { id: "62001073", name: "Aloo Tikki Wrap", price: 99, veg: true, rating: "4.0", desc: "Crispy tikki, chutneys, crunchy veggies." },
      ],
    },
  },
  {
    id: "4871008", name: "Himalayan Momo Hut", cuisines: ["Tibetan", "Chinese"], rating: 4.3, ratings: "4K+", cost: "₹250 for two",
    area: "Ahmedabad", km: 21.0, eta: 55, tags: ["momos", "chinese", "rolls"],
    menu: { Momos: [{ id: "62001081", name: "Veg Steamed Momos", price: 99, veg: true, best: true, desc: "8 pcs with red chutney." }] },
  },
  {
    id: "4871009", name: "Crust & Co. Pizza", cuisines: ["Pizzas", "Italian"], rating: 4.0, ratings: "6K+", cost: "₹400 for two",
    area: "Ahmedabad", km: 23.4, eta: 58, offer: "BUY 1 GET 1", tags: ["pizza"],
    menu: { Pizzas: [{ id: "62001091", name: "Margherita Pizza", price: 199, veg: true, desc: "Classic cheese and tomato." }] },
  },
];

/** The simulator's closest kitchens that make a 45-min slot: classmates' seeded orders use these. */
export const SIM_CLUSTER = R.filter((r) => r.eta <= 45)
  .sort((a, b) => a.eta - b.eta)
  .slice(0, 3)
  .map((r) => r.name);

const ALL = () => R.flatMap((r) => Object.entries(r.menu).flatMap(([cat, ds]) => ds.map((d) => ({ r, cat, d }))));
const findDish = (id: string) => ALL().find((x) => x.d.id === id);

const words = (q: string) =>
  q
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !["and", "the", "for", "with", "under"].includes(w));

function restaurantJson(r: Rest) {
  return {
    id: r.id, name: r.name, cuisines: r.cuisines, avgRating: r.rating, totalRatings: r.ratings, costForTwo: r.cost, areaName: r.area,
    distanceKm: r.km, deliveryTimeMinutes: r.eta, deliveryTimeRange: `${r.eta}-${r.eta + 5} mins`, veg: !!r.veg, offer: r.offer,
    availabilityStatus: "OPEN",
  };
}

interface Cart { restaurantId: string | null; lines: Map<string, number>; coupon: { code: string; discount: number } | null }
const cart: Cart = { restaurantId: null, lines: new Map(), coupon: null };

function cartData() {
  const r = R.find((x) => x.id === cart.restaurantId);
  const items = [...cart.lines.entries()].map(([id, quantity]) => {
    const d = findDish(id)!.d;
    return { menu_item_id: id, name: d.name, quantity, is_veg: d.veg, subtotal: d.price * quantity, total: d.price * quantity, final_price: d.price * quantity, in_stock: true };
  });
  const itemTotal = items.reduce((a, i) => a + i.final_price, 0);
  const delivery = items.length ? 38 : 0;
  const taxes = Math.round(itemTotal * 0.05);
  const discount = cart.coupon?.discount ?? 0;
  return {
    cart_id: items.length ? "cart_5517204" : null,
    restaurant: r ? { id: r.id, name: r.name, area: r.area } : null,
    items,
    item_count: items.reduce((a, i) => a + i.quantity, 0),
    pricing: { item_total: itemTotal, delivery_charge: delivery, taxes_and_charges: taxes, to_pay: items.length ? itemTotal + delivery + taxes - discount : 0 },
    offers: { coupon_applied: cart.coupon?.code ?? null, coupon_discount: discount, free_delivery_applied: false },
  };
}

const ok = (data: unknown, text = "ok") => ({ content: [{ type: "text", text }], structuredContent: { success: true, data } });
const err = (message: string) => ({ isError: true, content: [{ type: "text", text: message }], structuredContent: { success: false, error: { message } } });

function tool(name: string, a: any): unknown {
  switch (name) {
    case "get_addresses":
      return ok({
        addresses: [{ id: "addr_8812364", addressLine: "Beauki Hostel, IIT Gandhinagar, Palaj, Gandhinagar", phoneNumber: "XXXXXXXXXX", addressTag: "Hostel" }],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1, hasMore: false },
        resolution: { defaultAddressId: "addr_8812364", resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: [] },
      });
    case "search_restaurants": {
      const q = String(a.query ?? "").toLowerCase().trim();
      if (!q) return err("query cannot be empty");
      const byName = R.filter((r) => r.name.toLowerCase() === q);
      const hits = byName.length ? byName : R.filter((r) => r.tags.some((t) => t.includes(q) || q.includes(t)) || r.cuisines.some((c) => c.toLowerCase().includes(q)));
      const list = hits.length ? hits : R.slice(0, 4);
      return ok({ query: a.query, restaurants: list.map(restaurantJson), dishes: [], totalRestaurants: list.length, hasMore: false });
    }
    case "search_menu": {
      const ws = words(String(a.query ?? ""));
      const items = ALL()
        .filter(({ d, cat }) => ws.some((w) => `${d.name} ${cat}`.toLowerCase().includes(w)))
        .filter(({ d }) => (a.vegFilter === 1 ? d.veg : true))
        .map(({ r, d }) => ({
          menu_item_id: d.id, restaurant_id: r.id, restaurant_name: r.name, name: d.name, price: d.price, isVeg: d.veg, inStock: 1,
          rating: d.rating, isBestseller: !!d.best, hasVariants: false, hasAddons: false, ...(d.img ? { imageUrl: d.img } : {}),
        }));
      return { content: [{ type: "text", text: JSON.stringify({ success: true, data: { query: a.query, items, totalItems: items.length, hasMore: false } }) }] };
    }
    case "get_restaurant_menu": {
      const r = R.find((x) => x.id === String(a.restaurantId));
      if (!r) return err("restaurant not found");
      return ok({
        restaurant: {
          id: r.id, name: r.name, areaName: r.area, cuisines: r.cuisines, avgRating: r.rating, avgRatingString: r.rating.toFixed(1),
          totalRatingsString: r.ratings, costForTwoMessage: r.cost, isOpen: true, deliveryTime: r.eta, slaString: `${r.eta}-${r.eta + 5} MINS`,
        },
        categories: Object.entries(r.menu).map(([title, ds]) => ({
          title, totalItems: ds.length,
          items: ds.map((d) => ({ id: d.id, name: d.name, description: d.desc, price: d.price, inStock: 1, isVeg: d.veg, isBestseller: !!d.best, rating: d.rating, ...(d.img ? { imageUrl: d.img } : {}) })),
        })),
        totalCategories: Object.keys(r.menu).length, page: 1, pageSize: 8, hasMore: false,
      });
    }
    case "update_food_cart": {
      const lines = (a.cartItems ?? []) as { menu_item_id: string; quantity: number }[];
      for (const l of lines) if (findDish(l.menu_item_id)?.r.id !== a.restaurantId) return err("item_not_found");
      if (cart.restaurantId !== a.restaurantId) Object.assign(cart, { restaurantId: a.restaurantId, lines: new Map(), coupon: null });
      for (const l of lines) cart.lines.set(l.menu_item_id, l.quantity);
      return ok({ data: cartData(), statusCode: 0 });
    }
    case "get_food_cart":
      return ok({ data: cartData(), addressId: a.addressId });
    case "flush_food_cart":
      Object.assign(cart, { restaurantId: null, lines: new Map(), coupon: null });
      return ok({ data: cartData() });
    case "fetch_food_coupons":
      return ok({
        coupon_sections: [{ title: "Best offers for you", coupons: [{ id: "STUDENT20", title: "20% off up to ₹40", applicable: true }, { id: "BIG100", title: "₹100 off on ₹499", applicable: false }] }],
        summary: { total_coupons: 2, applicable_coupons: 1, sections_count: 1, filter_applied: "COD only" },
      });
    case "apply_food_coupon": {
      if (a.couponCode !== "STUDENT20" || !cart.lines.size) return err("coupon_not_applicable");
      const itemTotal = cartData().pricing.item_total;
      cart.coupon = { code: "STUDENT20", discount: Math.min(40, Math.round(itemTotal * 0.2)) };
      const c = cartData();
      return ok({ statusCode: 0, data: { cart_id: c.cart_id, pricing: { item_total: c.pricing.item_total, coupon_discount: cart.coupon.discount, to_pay: c.pricing.to_pay }, offers: c.offers, item_count: c.item_count } });
    }
    case "get_payment_options":
      return ok({
        allMethods: [{ id: "upi_gpay", displayName: "Google Pay UPI", kind: "intent" }, { id: "upi_phonepe", displayName: "PhonePe UPI", kind: "intent" }],
        cod: { available: true, id: "cod", displayName: "Cash on delivery" }, agenticPaymentEligible: false, placeOrderToolName: "place_food_order",
      });
  }
  return err(`${name} is not in the dev mock`);
}

export function startDevSwiggy(port = 4010): Promise<{ url: string; close: () => Promise<void> }> {
  const clients = new Map<string, string[]>();
  const codes = new Map<string, { challenge: string; redirect: string }>();
  const access = new Set<string>();
  const refresh = new Set<string>();
  let base = "";
  const json = (res: http.ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const body = (req: http.IncomingMessage) => new Promise<string>((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const issue = () => {
    const a = crypto.randomUUID(); const r = crypto.randomUUID();
    access.add(a); refresh.add(r);
    return { access_token: a, refresh_token: r, token_type: "Bearer", expires_in: 432000, scope: "mcp:tools" };
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, base);
    if (url.pathname === "/.well-known/oauth-authorization-server")
      return json(res, 200, { issuer: `${base}/auth`, authorization_endpoint: `${base}/auth/authorize`, token_endpoint: `${base}/auth/token`, registration_endpoint: `${base}/auth/register`, code_challenge_methods_supported: ["S256"] });
    if (url.pathname === "/auth/register" && req.method === "POST") {
      const b = JSON.parse(await body(req)); const id = `devclient_${clients.size + 1}`; clients.set(id, b.redirect_uris);
      return json(res, 201, { client_id: id, redirect_uris: b.redirect_uris });
    }
    if (url.pathname === "/auth/authorize") {
      const p = url.searchParams; const code = crypto.randomUUID();
      codes.set(code, { challenge: p.get("code_challenge")!, redirect: p.get("redirect_uri")! });
      const back = new URL(p.get("redirect_uri")!); back.searchParams.set("code", code); back.searchParams.set("state", p.get("state")!);
      res.writeHead(302, { Location: back.toString() }); return res.end();
    }
    if (url.pathname === "/auth/token" && req.method === "POST") {
      const b = JSON.parse(await body(req));
      if (b.grant_type === "authorization_code") {
        const c = codes.get(b.code); codes.delete(b.code);
        const exp = crypto.createHash("sha256").update(b.code_verifier ?? "").digest("base64url");
        if (!c || c.challenge !== exp) return json(res, 400, { error: "invalid_grant" });
        return json(res, 200, issue());
      }
      if (b.grant_type === "refresh_token" && refresh.delete(b.refresh_token)) return json(res, 200, issue());
      return json(res, 400, { error: "invalid_grant" });
    }
    if (url.pathname === "/food" && req.method === "POST") {
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const msg = JSON.parse(await body(req));
      if (!access.has(token)) return json(res, 401, { jsonrpc: "2.0", id: msg.id, error: { code: -32001, message: "auth" } });
      if (msg.id === undefined) { res.writeHead(202); return res.end(); }
      const reply = (result: unknown) => json(res, 200, { jsonrpc: "2.0", id: msg.id, result });
      if (msg.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "dev-swiggy-food" } });
      if (msg.method === "tools/list")
        return reply({ tools: ["get_addresses", "search_restaurants", "search_menu", "get_restaurant_menu", "update_food_cart", "get_food_cart", "flush_food_cart", "fetch_food_coupons", "apply_food_coupon", "get_payment_options", "place_food_order"].map((name) => ({ name, inputSchema: { type: "object" } })) });
      if (msg.method === "tools/call") {
        await new Promise((r) => setTimeout(r, 120 + Math.random() * 260)); // feel like a network call
        return reply(tool(msg.params.name, msg.params.arguments ?? {}));
      }
      return json(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "no method" } });
    }
    json(res, 404, { error: "not found" });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve({ url: base, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}
