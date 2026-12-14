/**
 * Drop Buddy's tools. Each one runs one or more real Swiggy Food MCP calls
 * (all visible in the MCP trace panel). The model never sees raw IDs it could
 * mistype: dishes get short option ids ("o3") that map back to exact MCP ids.
 *
 * There is deliberately NO tool that places an order.
 */
import { callTool } from "../swiggy/mcp";
import { toMenuItem, toCartView, toCoupons, type CartView } from "../swiggy/normalize";
import { getSlot, slotSnapshot } from "../slots";
import type { ToolDef } from "../llm/types";
import { etaCache, etaKey, type BuddySession, type DishOption } from "./session";

export type BuddyEvent =
  | { type: "options"; options: DishOption[]; note?: string }
  | { type: "cart"; cart: CartView }
  | { type: "status"; text: string };

export interface ToolCtx {
  session: BuddySession;
  emit: (e: BuddyEvent) => void;
}

const MAX_ETA_LOOKUPS = 4;
const MAX_OPTIONS_SHOWN = 3;

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "find_dishes",
    description:
      "Search Swiggy dishes near the hostel (Swiggy MCP search_menu) and check which restaurants can make the drop slot (search_restaurants delivery time). Returns candidates with optionId, price in rupees, restaurant, etaMinutes and slotEligible.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Dish or cuisine words to search, e.g. 'chilli paneer', 'veg thali', 'chicken biryani'. Not the whole sentence." },
        maxPrice: { type: "number", description: "Budget per dish in rupees, if the student gave one" },
        vegOnly: { type: "boolean", description: "true if the student wants vegetarian" },
      },
      required: ["query"],
    },
  },
  {
    name: "show_options",
    description:
      "Show up to 3 dish cards to the student, each with an 'Add to drop' button. Only use optionIds returned by find_dishes with slotEligible true.",
    parameters: {
      type: "object",
      properties: {
        optionIds: { type: "array", items: { type: "string" }, maxItems: 3 },
        note: { type: "string", description: "Optional one-line caption above the cards" },
      },
      required: ["optionIds"],
    },
  },
  {
    name: "add_to_drop",
    description:
      "Put a dish in the student's real Swiggy cart for the drop (Swiggy MCP update_food_cart, then get_food_cart). Only after the student chose it. If the cart holds another restaurant's items, this returns needsConfirmation; ask the student, then call again with replaceCart true.",
    parameters: {
      type: "object",
      properties: {
        optionId: { type: "string" },
        quantity: { type: "integer", minimum: 1, maximum: 5 },
        replaceCart: { type: "boolean", description: "true only after the student agreed to replace a cart from another restaurant" },
      },
      required: ["optionId"],
    },
  },
  {
    name: "find_and_apply_best_coupon",
    description:
      "Look up coupons for the restaurant in the cart (fetch_food_coupons) and apply the first one that really gives a discount (apply_food_coupon). Call right after a successful add_to_drop.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "view_cart",
    description: "Show the current Swiggy cart (get_food_cart).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "clear_cart",
    description: "Empty the Swiggy cart (flush_food_cart). Only when the student asks to start over.",
    parameters: { type: "object", properties: {} },
  },
];

// ---------- helpers ----------

async function ensureAddress(s: BuddySession): Promise<string> {
  if (s.addressId) return s.addressId;
  const r = await callTool("get_addresses", {});
  const id = r.data?.resolution?.defaultAddressId || r.data?.addresses?.[0]?.id;
  if (!id) throw new Error("No saved address on the Swiggy account. Add the hostel address in the Swiggy app.");
  s.addressId = String(id);
  return s.addressId;
}

async function lookupEta(addressId: string, restaurantId: string, restaurantName: string) {
  const key = etaKey(addressId, restaurantId);
  if (etaCache.has(key)) return etaCache.get(key)!;
  const r = await callTool("search_restaurants", { query: restaurantName, addressId });
  for (const rest of r.data?.restaurants ?? []) {
    if (rest?.id != null && typeof rest.deliveryTimeMinutes === "number") {
      etaCache.set(etaKey(addressId, String(rest.id)), rest.deliveryTimeMinutes);
    }
  }
  if (!etaCache.has(key)) {
    const byName = (r.data?.restaurants ?? []).find(
      (x: any) => String(x?.name).toLowerCase() === restaurantName.toLowerCase(),
    );
    etaCache.set(key, typeof byName?.deliveryTimeMinutes === "number" ? byName.deliveryTimeMinutes : null);
  }
  return etaCache.get(key)!;
}

async function readCart(ctx: ToolCtx, addressId: string): Promise<CartView | null> {
  const r = await callTool("get_food_cart", { addressId });
  if (!r.ok) return null;
  const cart = toCartView(r.data, r.source === "simulated");
  ctx.session.lastCart = cart;
  ctx.emit({ type: "cart", cart });
  return cart;
}

const brief = (o: DishOption) => ({
  optionId: o.optionId,
  name: o.name,
  price: o.price,
  restaurant: o.restaurantName,
  etaMinutes: o.etaMinutes,
  slotEligible: o.slotEligible,
  veg: o.isVeg,
  rating: o.rating,
  bestseller: o.isBestseller,
  needsCustomisation: o.needsCustomisation,
});

const cartBrief = (c: CartView | null) =>
  c && {
    restaurant: c.restaurantName,
    items: c.items.map((i) => `${i.quantity} x ${i.name}`),
    itemTotal: c.itemTotal,
    swiggyDeliveryCharge: c.deliveryCharge,
    coupon: c.couponCode ? { code: c.couponCode, discount: c.couponDiscount } : null,
    toPay: c.toPay,
  };

// ---------- executors ----------

export async function runTool(name: string, args: Record<string, any>, ctx: ToolCtx): Promise<unknown> {
  const s = ctx.session;
  const slot = getSlot(s.slotId);

  switch (name) {
    case "find_dishes": {
      const addressId = await ensureAddress(s);
      const query = String(args.query ?? "").trim();
      if (!query) return { error: "query is required" };
      const maxPrice = typeof args.maxPrice === "number" && args.maxPrice > 0 ? args.maxPrice : null;
      const r = await callTool("search_menu", {
        query,
        addressId,
        ...(args.vegOnly ? { vegFilter: 1 } : {}),
      });
      if (!r.ok) return { error: r.error ?? "search_menu failed" };

      const items = ((r.data?.items ?? []) as any[])
        .map(toMenuItem)
        .filter((i): i is NonNullable<typeof i> => !!i && i.inStock)
        .filter((i) => (maxPrice ? i.price != null && i.price <= maxPrice : true))
        .filter((i) => (args.vegOnly ? i.isVeg !== false : true))
        .slice(0, 12);

      // which restaurants make the slot? (search_menu has no delivery time)
      const toCheck = [...new Map(items.map((i) => [i.restaurantId, i.restaurantName])).entries()]
        .filter(([id]) => !etaCache.has(etaKey(addressId, id)))
        .slice(0, MAX_ETA_LOOKUPS);
      await Promise.all(toCheck.map(([id, nm]) => lookupEta(addressId, id, nm)));

      const options: DishOption[] = items.map((i) => {
        const eta = etaCache.get(etaKey(addressId, i.restaurantId)) ?? null;
        const opt: DishOption = {
          ...i,
          optionId: `o${s.nextOptionNo++}`,
          etaMinutes: eta,
          slotEligible: eta == null ? null : eta <= slot.maxEtaMinutes,
        };
        s.options.set(opt.optionId, opt);
        return opt;
      });
      options.sort(
        (a, b) =>
          Number(b.slotEligible === true) - Number(a.slotEligible === true) ||
          Number(a.needsCustomisation) - Number(b.needsCustomisation) ||
          (b.rating ?? 0) - (a.rating ?? 0),
      );
      return {
        query,
        maxPrice,
        found: items.length,
        makeTheSlot: options.filter((o) => o.slotEligible).length,
        slot: `${slot.hostel} ${slot.label} drop (restaurants must deliver in <= ${slot.maxEtaMinutes} min)`,
        candidates: options.slice(0, 8).map(brief),
      };
    }

    case "show_options": {
      const ids: string[] = Array.isArray(args.optionIds) ? args.optionIds : [];
      const chosen = ids
        .map((id) => s.options.get(String(id)))
        .filter((o): o is DishOption => !!o && o.slotEligible === true)
        .slice(0, MAX_OPTIONS_SHOWN);
      if (!chosen.length) return { error: "None of those optionIds are slot-eligible results from find_dishes." };
      ctx.emit({ type: "options", options: chosen, note: args.note });
      return { shown: chosen.map((o) => o.optionId) };
    }

    case "add_to_drop": {
      const opt = s.options.get(String(args.optionId));
      if (!opt) return { error: `Unknown optionId ${args.optionId}. Use one from find_dishes.` };
      if (opt.slotEligible !== true) return { error: `${opt.restaurantName} can't deliver within the ${slot.label} slot.` };
      if (opt.needsCustomisation) {
        return {
          error: `${opt.name} needs a size/variant choice, which this prototype can't make yet. Suggest a different dish.`,
        };
      }
      const addressId = await ensureAddress(s);
      const qty = Math.min(5, Math.max(1, Number(args.quantity ?? 1)));
      const current = await readCart(ctx, addressId);

      const otherRestaurant =
        current && current.items.length > 0 && current.restaurantId && current.restaurantId !== opt.restaurantId;
      if (otherRestaurant && !(args.replaceCart || s.allowCartReplace)) {
        return {
          needsConfirmation: true,
          message: `The cart already has ${current!.items.map((i) => i.name).join(", ")} from ${current!.restaurantName}. Swiggy carts hold one restaurant, so adding ${opt.name} replaces them. Ask the student first.`,
        };
      }
      s.allowCartReplace = false;

      // send the whole desired cart for this restaurant: existing lines + this one
      const lines = new Map<string, number>();
      if (current && !otherRestaurant) {
        for (const i of current.items) if (i.menuItemId) lines.set(i.menuItemId, i.quantity);
      }
      lines.set(opt.menuItemId, (lines.get(opt.menuItemId) ?? 0) + qty);

      const r = await callTool("update_food_cart", {
        restaurantId: opt.restaurantId,
        restaurantName: opt.restaurantName,
        addressId,
        cartItems: [...lines.entries()].map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
      });
      if (!r.ok) return { error: r.error ?? "update_food_cart failed" };
      const cart = await readCart(ctx, addressId);
      const inCart = cart?.items.find((i) => i.menuItemId === opt.menuItemId);
      return {
        added: inCart ? `${inCart.quantity} x ${opt.name}` : null,
        warning: inCart ? undefined : "Cart did not show the item after update. Tell the student to retry.",
        cart: cartBrief(cart),
        drop: slotSnapshot(slot),
      };
    }

    case "find_and_apply_best_coupon": {
      const addressId = await ensureAddress(s);
      const cart = s.lastCart ?? (await readCart(ctx, addressId));
      if (!cart?.restaurantId || !cart.items.length) return { applied: null, reason: "Cart is empty." };
      if (cart.couponDiscount > 0) return { applied: cart.couponCode, discount: cart.couponDiscount, alreadyApplied: true };

      const c = await callTool("fetch_food_coupons", { restaurantId: cart.restaurantId, addressId });
      if (!c.ok) return { applied: null, reason: c.error ?? "Could not load coupons." };
      const usable = toCoupons(c.data).filter((x) => x.applicable).slice(0, 2);
      if (!usable.length) return { applied: null, reason: "No coupon applies to this cart right now." };

      for (const coupon of usable) {
        const a = await callTool("apply_food_coupon", {
          couponCode: coupon.code,
          addressId,
          ...(cart.cartId && cart.cartId !== "demo-cart" ? { cartId: cart.cartId } : {}),
        });
        if (!a.ok) continue;
        const after = toCartView(a.data, a.source === "simulated");
        // a coupon counts only when the cart shows a discount > 0
        if (after.couponDiscount > 0) {
          const merged = { ...after, items: after.items.length ? after.items : cart.items };
          s.lastCart = merged;
          ctx.emit({ type: "cart", cart: merged });
          return { applied: coupon.code, title: coupon.title, discount: after.couponDiscount, toPay: after.toPay };
        }
      }
      return { applied: null, reason: "Coupons were suggested but none gave a discount on this cart." };
    }

    case "view_cart": {
      const cart = await readCart(ctx, await ensureAddress(s));
      return { cart: cartBrief(cart), drop: slotSnapshot(slot) };
    }

    case "clear_cart": {
      const addressId = await ensureAddress(s);
      const r = await callTool("flush_food_cart", { addressId });
      await readCart(ctx, addressId);
      return r.ok ? { cleared: true } : { error: r.error };
    }
  }
  return { error: `Unknown tool ${name}` };
}
