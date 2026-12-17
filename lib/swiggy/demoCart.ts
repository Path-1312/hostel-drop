/**
 * DEMO_MODE cart. Replaying a recorded cart would show the wrong items, so in demo
 * mode the cart tools run against this local cart. Every dish, name and price comes
 * from recorded search_menu / get_restaurant_menu fixtures; nothing is invented.
 * Responses carry `simulated: true` and the trace marks them "simulated".
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { toMenuItem, toRupees, type MenuItem } from "./normalize";

export const DEMO_CART_TOOLS = new Set([
  "update_food_cart",
  "get_food_cart",
  "flush_food_cart",
  "apply_food_coupon",
]);

interface DemoLine {
  item: MenuItem;
  quantity: number;
}

const g = globalThis as unknown as {
  __hdDemoCart?: { restaurantId: string | null; restaurantName: string | null; lines: DemoLine[]; coupon: { code: string; discount: number } | null };
};
const cart = () => (g.__hdDemoCart ??= { restaurantId: null, restaurantName: null, lines: [], coupon: null });

function readFixtures(tool: string): any[] {
  const dir = path.join(config.fixturesDir, "food", tool);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(".json") && n !== "_latest.json")
    .map((n) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, n), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function envelopeOf(result: any): any {
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.find?.((c: any) => c.type === "text")?.text;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Finds a recorded menu item by id in search_menu and get_restaurant_menu fixtures. */
function findRecordedItem(menuItemId: string): MenuItem | null {
  for (const f of readFixtures("search_menu")) {
    for (const raw of envelopeOf(f.result)?.data?.items ?? []) {
      const it = toMenuItem(raw);
      if (it?.menuItemId === menuItemId) return it;
    }
  }
  for (const f of readFixtures("get_restaurant_menu")) {
    const d = envelopeOf(f.result)?.data;
    const restaurantId = String(f.args?.restaurantId ?? d?.restaurant?.id ?? "");
    const groups = (d?.categories ?? []).flatMap((cat: any) => (Array.isArray(cat?.subcategories) ? cat.subcategories : [cat]));
    for (const cat of groups) {
      for (const raw of cat?.items ?? cat?.menuItems ?? []) {
        const it = toMenuItem({ restaurant_id: restaurantId, restaurant_name: d?.restaurant?.name, ...raw });
        if (it?.menuItemId === menuItemId) return it;
      }
    }
  }
  return null;
}

/** Delivery charge the real cart showed when the team recorded it, if any. */
function recordedDeliveryCharge(): number | null {
  for (const f of readFixtures("get_food_cart")) {
    const env = envelopeOf(f.result);
    const v = toRupees(env?.data?.data?.pricing?.delivery_charge);
    if (v) return v;
  }
  return null;
}

/** Coupon discount from a real apply_food_coupon recording with the same code. */
function recordedCouponDiscount(code: string): number | null {
  for (const f of readFixtures("apply_food_coupon")) {
    if (String(f.args?.couponCode ?? "").toUpperCase() !== code.toUpperCase()) continue;
    const d = envelopeOf(f.result)?.data;
    const v = toRupees(d?.offers?.coupon_discount ?? d?.pricing?.coupon_discount);
    if (v) return v;
  }
  return null;
}

const ok = (data: unknown, message?: string) => ({
  content: [{ type: "text", text: message ?? "Demo cart updated (simulated)." }],
  structuredContent: { success: true, simulated: true, data, message },
});
const fail = (message: string) => ({
  isError: true,
  content: [{ type: "text", text: message }],
  structuredContent: { success: false, simulated: true, error: { message } },
});

function cartPayload() {
  const c = cart();
  const itemTotal = c.lines.reduce((a, l) => a + (l.item.price ?? 0) * l.quantity, 0);
  const delivery = c.lines.length ? recordedDeliveryCharge() : null;
  const discount = c.coupon?.discount ?? 0;
  return {
    cart_id: c.lines.length ? "demo-cart" : null,
    simulated: true,
    restaurant: c.restaurantId ? { id: c.restaurantId, name: c.restaurantName } : null,
    items: c.lines.map((l) => ({
      menu_item_id: l.item.menuItemId,
      name: l.item.name,
      quantity: l.quantity,
      is_veg: l.item.isVeg,
      final_price: (l.item.price ?? 0) * l.quantity,
      ...(l.item.imageUrl ? { imageUrl: l.item.imageUrl } : {}),
      in_stock: true,
    })),
    item_count: c.lines.reduce((a, l) => a + l.quantity, 0),
    pricing: {
      item_total: itemTotal,
      delivery_charge: delivery,
      to_pay: Math.max(0, itemTotal + (delivery ?? 0) - discount),
    },
    offers: { coupon_applied: c.coupon?.code ?? null, coupon_discount: discount },
  };
}

export function resetDemoCart() {
  g.__hdDemoCart = { restaurantId: null, restaurantName: null, lines: [], coupon: null };
}

export function handleDemoCart(tool: string, args: Record<string, any>): unknown {
  const c = cart();
  switch (tool) {
    case "get_food_cart":
      return ok({ data: cartPayload() }, "Demo cart (simulated).");

    case "flush_food_cart":
      resetDemoCart();
      return ok({ data: cartPayload() }, "Demo cart cleared.");

    case "update_food_cart": {
      const restaurantId = String(args.restaurantId ?? "");
      const lines: DemoLine[] = [];
      for (const ci of (args.cartItems ?? []) as any[]) {
        const id = String(ci.menu_item_id ?? ci.menuItemId ?? ci.id ?? "");
        const item = findRecordedItem(id);
        if (!item) return fail(`Item ${id} is not in the recorded menus, so the demo cart can't add it.`);
        lines.push({ item, quantity: Math.max(1, Number(ci.quantity ?? 1)) });
      }
      if (c.restaurantId && c.restaurantId !== restaurantId) {
        c.lines = []; // same as Swiggy: a new restaurant replaces the cart
        c.coupon = null;
      }
      c.restaurantId = restaurantId;
      c.restaurantName = (args.restaurantName as string) ?? lines[0]?.item.restaurantName ?? null;
      for (const l of lines) {
        const existing = c.lines.find((x) => x.item.menuItemId === l.item.menuItemId);
        if (existing) existing.quantity = l.quantity;
        else c.lines.push(l);
      }
      return ok(cartPayload(), "Item added to demo cart (simulated).");
    }

    case "apply_food_coupon": {
      const code = String(args.couponCode ?? "");
      if (!c.lines.length) return fail("Cart is empty.");
      const discount = recordedCouponDiscount(code);
      if (!discount) {
        return fail(`No real result for coupon ${code} was recorded, so demo mode can't apply it.`);
      }
      c.coupon = { code, discount };
      return ok(cartPayload(), `Coupon ${code} applied (from a recorded real result).`);
    }
  }
  return fail(`${tool} is not simulated`);
}
