/**
 * Local stand-in for mcp.swiggy.com, following the documented contract:
 * RFC 8414 discovery, DCR at /auth/register, PKCE S256 at /auth/authorize + /auth/token
 * (JSON body, rotating refresh tokens), and stateless JSON-RPC at /food.
 * Data here is placeholder test data, not Swiggy data.
 */
import http from "node:http";
import crypto from "node:crypto";

export const RESTAURANTS = [
  { id: "r1", name: "Test Kitchen A", cuisines: ["North Indian"], deliveryTimeMinutes: 32 },
  { id: "r2", name: "Test Kitchen B", cuisines: ["Biryani"], deliveryTimeMinutes: 52 },
  { id: "r3", name: "Test Kitchen C", cuisines: ["Chinese"], deliveryTimeMinutes: 38 },
];
const rName = (id: string) => RESTAURANTS.find((r) => r.id === id)!.name;
export const MENU = [
  { menu_item_id: "m1", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Roll", price: 129, isVeg: true, inStock: true, rating: 4.1, hasVariants: false },
  { menu_item_id: "m2", restaurant_id: "r3", restaurant_name: rName("r3"), name: "Test Chilli Paneer", price: 149, isVeg: true, inStock: true, rating: 4.4, hasVariants: false },
  { menu_item_id: "m3", restaurant_id: "r2", restaurant_name: rName("r2"), name: "Test Far Away Wrap", price: 139, isVeg: true, inStock: true, rating: 4.8, hasVariants: false },
  { menu_item_id: "m4", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Chilli Chicken", price: 189, isVeg: false, inStock: true, rating: 4.0, hasVariants: false },
  { menu_item_id: "m5", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Combo", price: 119, isVeg: true, inStock: true, rating: 4.9, hasVariants: true, variantsV2: [{ group_id: "g1" }] },
  { menu_item_id: "m6", restaurant_id: "r3", restaurant_name: rName("r3"), name: "Test Sold Out", price: 99, isVeg: true, inStock: 0, rating: 5, hasVariants: false },
];
// Query-specific dishes, so tests can tell searches apart (default searches return MENU)
export const SPECIAL_MENU: Record<string, typeof MENU> = {
  khichdi: [
    { menu_item_id: "k1", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Dal Khichdi", price: 109, isVeg: true, inStock: 1, rating: 4.2, hasVariants: false },
    { menu_item_id: "k2", restaurant_id: "r3", restaurant_name: rName("r3"), name: "Test Masala Khichdi", price: 119, isVeg: true, inStock: 1, rating: 4.0, hasVariants: false },
  ] as any,
  biryani: [
    { menu_item_id: "b1", restaurant_id: "r3", restaurant_name: rName("r3"), name: "Test Chicken Biryani", price: 149, isVeg: false, inStock: 1, rating: 4.5, hasVariants: false },
    { menu_item_id: "b2", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Veg Biryani", price: 139, isVeg: true, inStock: 1, rating: 4.1, hasVariants: false },
    { menu_item_id: "b3", restaurant_id: "r1", restaurant_name: rName("r1"), name: "Test Family Biryani", price: 289, isVeg: false, inStock: 1, rating: 4.6, hasVariants: false },
  ] as any,
};
const ALL_ITEMS = () => [...MENU, ...Object.values(SPECIAL_MENU).flat()];

function cartData(state: MockState) {
  const items = [...state.cart.lines.entries()].map(([id, quantity]) => {
    const m = ALL_ITEMS().find((x) => x.menu_item_id === id)!;
    return { menu_item_id: id, name: m.name, quantity, is_veg: m.isVeg, final_price: m.price * quantity, in_stock: true };
  });
  const itemTotal = items.reduce((a, i) => a + i.final_price, 0);
  const discount = state.cart.coupon?.discount ?? 0;
  return {
    cart_id: items.length ? "cart_1" : null,
    restaurant: state.cart.restaurantId ? { id: state.cart.restaurantId, name: rName(state.cart.restaurantId) } : null,
    items,
    item_count: items.reduce((a, i) => a + i.quantity, 0),
    pricing: { item_total: itemTotal, delivery_charge: items.length ? 38 : 0, taxes_and_charges: 0, to_pay: items.length ? itemTotal + 38 - discount : 0 },
    offers: { coupon_applied: state.cart.coupon?.code ?? null, coupon_discount: discount, free_delivery_applied: false },
  };
}

export interface MockState {
  cart: { restaurantId: string | null; lines: Map<string, number>; coupon: { code: string; discount: number } | null };
  updateCalls: any[];
  clients: Map<string, { redirect_uris: string[] }>;
  codes: Map<string, { challenge: string; redirect_uri: string; client_id: string }>;
  access: Set<string>;
  refresh: Set<string>;
  calls: { method: string; tool?: string; auth?: string }[];
  expireNextAccess: boolean;
}

export function startMockSwiggy(port = 0): Promise<{
  url: string;
  state: MockState;
  close: () => Promise<void>;
  authorize: (authUrl: string) => Promise<{ code: string; state: string }>;
}> {
  const state: MockState = {
    clients: new Map(),
    codes: new Map(),
    access: new Set(),
    refresh: new Set(),
    calls: [],
    expireNextAccess: false,
    cart: { restaurantId: null, lines: new Map(), coupon: null },
    updateCalls: [],
  };
  let base = "";

  const json = (res: http.ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const readBody = (req: http.IncomingMessage) =>
    new Promise<string>((r) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => r(b));
    });
  const issue = () => {
    const a = crypto.randomUUID();
    const r = crypto.randomUUID();
    state.access.add(a);
    state.refresh.add(r);
    return { access_token: a, refresh_token: r, token_type: "Bearer", expires_in: 432000, scope: "mcp:tools" };
  };

  const toolResult = (data: unknown) => ({
    content: [{ type: "text", text: "summary for the model" }],
    structuredContent: { success: true, data },
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, base);
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(res, 200, {
        issuer: `${base}/auth`,
        authorization_endpoint: `${base}/auth/authorize`,
        token_endpoint: `${base}/auth/token`,
        registration_endpoint: `${base}/auth/register`,
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/auth/register" && req.method === "POST") {
      const body = JSON.parse(await readBody(req));
      const id = `client_${state.clients.size + 1}`;
      state.clients.set(id, { redirect_uris: body.redirect_uris });
      return json(res, 201, { client_id: id, redirect_uris: body.redirect_uris });
    }
    if (url.pathname === "/auth/authorize") {
      // Real Swiggy shows phone + OTP here; the mock approves immediately.
      const p = url.searchParams;
      const client = state.clients.get(p.get("client_id")!);
      if (!client || !client.redirect_uris.includes(p.get("redirect_uri")!)) {
        return json(res, 400, { error: "invalid_request" });
      }
      if (p.get("code_challenge_method") !== "S256") return json(res, 400, { error: "S256 only" });
      const code = crypto.randomUUID();
      state.codes.set(code, {
        challenge: p.get("code_challenge")!,
        redirect_uri: p.get("redirect_uri")!,
        client_id: p.get("client_id")!,
      });
      const back = new URL(p.get("redirect_uri")!);
      back.searchParams.set("code", code);
      back.searchParams.set("state", p.get("state")!);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    if (url.pathname === "/auth/token" && req.method === "POST") {
      const b = JSON.parse(await readBody(req));
      if (b.grant_type === "authorization_code") {
        const c = state.codes.get(b.code);
        state.codes.delete(b.code);
        const expected = crypto.createHash("sha256").update(b.code_verifier ?? "").digest("base64url");
        if (!c || c.challenge !== expected || c.redirect_uri !== b.redirect_uri) {
          return json(res, 400, { error: "invalid_grant" });
        }
        return json(res, 200, issue());
      }
      if (b.grant_type === "refresh_token") {
        if (!state.refresh.has(b.refresh_token)) return json(res, 400, { error: "invalid_grant" });
        state.refresh.delete(b.refresh_token); // rotation
        return json(res, 200, issue());
      }
      return json(res, 400, { error: "unsupported_grant_type" });
    }
    if (url.pathname === "/food" && req.method === "POST") {
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const msg = JSON.parse(await readBody(req));
      state.calls.push({ method: msg.method, tool: msg.params?.name, auth: token });
      if (state.expireNextAccess) {
        state.expireNextAccess = false;
        state.access.delete(token);
      }
      if (!state.access.has(token)) {
        return json(res, 401, { jsonrpc: "2.0", id: msg.id, error: { code: -32001, message: "auth" } });
      }
      if (msg.id === undefined) {
        res.writeHead(202);
        return res.end();
      }
      const ok = (result: unknown) => json(res, 200, { jsonrpc: "2.0", id: msg.id, result });
      switch (msg.method) {
        case "initialize":
          return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-food" } });
        case "tools/list":
          return ok({
            tools: ["get_addresses", "search_restaurants", "search_menu", "place_food_order"].map((name) => ({
              name,
              inputSchema: { type: "object" },
            })),
          });
        case "tools/call": {
          const { name, arguments: args } = msg.params;
          if (name === "get_addresses") {
            return ok(
              toolResult({
                addresses: [{ id: "addr_hostelB", addressLine: "Hostel B, IIT Gandhinagar, Palaj", phoneNumber: "9876543210", addressTag: "Hostel" }],
                pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1, hasMore: false },
                resolution: { defaultAddressId: "addr_hostelB", resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: [] },
              }),
            );
          }
          if (name === "search_restaurants") {
            if (!args?.query) {
              return ok({ isError: true, content: [{ type: "text", text: "query cannot be empty" }] });
            }
            const q = String(args.query).toLowerCase();
            const named = RESTAURANTS.filter((r) => r.name.toLowerCase() === q);
            return ok(
              toolResult({
                query: args.query,
                restaurants: named.length ? named : RESTAURANTS.slice(0, 2),
              }),
            );
          }
          if (name === "search_menu") {
            const special = Object.entries(SPECIAL_MENU).find(([k]) => String(args.query).toLowerCase().includes(k));
            const items = (special ? special[1] : MENU).filter((m) => (args.vegFilter === 1 ? m.isVeg : true));
            // this one answers with the envelope only in the text block
            return ok({
              content: [{ type: "text", text: JSON.stringify({ success: true, data: { query: args.query, items, totalItems: items.length, hasMore: false } }) }],
            });
          }
          if (name === "update_food_cart") {
            const lines = (args.cartItems ?? []) as { menu_item_id: string; quantity: number }[];
            for (const l of lines) {
              const m = ALL_ITEMS().find((x) => x.menu_item_id === l.menu_item_id);
              if (!m || m.restaurant_id !== args.restaurantId) {
                return ok({ isError: true, content: [{ type: "text", text: "item_not_found" }], structuredContent: { success: false, error: { message: "item_not_found" } } });
              }
            }
            if (state.cart.restaurantId !== args.restaurantId) state.cart = { restaurantId: args.restaurantId, lines: new Map(), coupon: null };
            for (const l of lines) state.cart.lines.set(l.menu_item_id, l.quantity); // set semantics
            state.updateCalls.push(args);
            return ok(toolResult(cartData(state)));
          }
          if (name === "get_food_cart") return ok(toolResult({ data: cartData(state) }));
          if (name === "flush_food_cart") {
            state.cart = { restaurantId: null, lines: new Map(), coupon: null };
            return ok(toolResult({ data: cartData(state) }));
          }
          if (name === "fetch_food_coupons") {
            return ok(
              toolResult({
                coupon_sections: [
                  { title: "Best offers", coupons: [{ id: "NOPE", title: "Not for this cart", applicable: false }, { id: "FEAST", title: "Rs 20 off", applicable: true }] },
                ],
                summary: { total_coupons: 2, applicable_coupons: 1, sections_count: 1, filter_applied: "COD" },
              }),
            );
          }
          if (name === "apply_food_coupon") {
            if (args.couponCode !== "FEAST" || !state.cart.lines.size) {
              return ok({ isError: true, content: [{ type: "text", text: "coupon_not_applicable" }] });
            }
            state.cart.coupon = { code: "FEAST", discount: 20 };
            return ok(toolResult(cartData(state)));
          }
          return ok(toolResult({}));
        }
      }
      return json(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "no method" } });
    }
    json(res, 404, { error: "not found" });
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      base = `http://127.0.0.1:${addr.port}`;
      resolve({
        url: base,
        state,
        close: () => new Promise((r) => server.close(() => r())),
        authorize: async (authUrl: string) => {
          const res = await fetch(authUrl, { redirect: "manual" });
          const loc = new URL(res.headers.get("location")!);
          return { code: loc.searchParams.get("code")!, state: loc.searchParams.get("state")! };
        },
      });
    });
  });
}
