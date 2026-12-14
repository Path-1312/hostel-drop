/**
 * Drop Buddy's tools. Each Swiggy-backed tool runs one or more real Swiggy Food MCP
 * calls (all visible in the MCP trace panel). The model never handles raw ids it could
 * mistype: dishes get short option ids ("o3") that map back to exact MCP ids.
 *
 * Local tools (brief section 7): get_slot_info, get_budget. There is deliberately
 * NO tool that places an order or joins the slot: the student does that on S4.
 */
import { callTool } from "../swiggy/mcp";
import type { CartView } from "../swiggy/normalize";
import { hostelAddressId } from "../swiggy/address";
import { slotView, budgetView } from "../store";
import type { ToolDef } from "../llm/types";
import type { BuddySession, DishOption } from "./session";
import { searchSlotDishes } from "./dishes";
import { applyBestCoupon, readCart as readCartRaw } from "./coupons";

export type BuddyEvent =
  | { type: "options"; options: DishOption[]; note?: string }
  | { type: "cart"; cart: CartView }
  | { type: "status"; text: string };

export interface ToolCtx {
  session: BuddySession;
  emit: (e: BuddyEvent) => void;
}

const MAX_OPTIONS_SHOWN = 3;

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "find_dishes",
    description:
      "Search Swiggy dishes near the hostel (Swiggy MCP search_menu) and check which restaurants can make the drop slot (search_restaurants delivery time). Returns candidates with optionId, price in rupees per dish, restaurant, etaMinutes and slotEligible.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Dish or cuisine words to search, e.g. 'chilli paneer', 'veg thali', 'chicken biryani'. Not the whole sentence." },
        maxPrice: { type: "number", description: "Budget PER DISH in rupees. If the budget covers several people, divide it." },
        vegOnly: { type: "boolean", description: "true if the student wants vegetarian" },
      },
      required: ["query"],
    },
  },
  {
    name: "show_options",
    description:
      "Show up to 3 dish cards to the student, each with an 'Add to drop' button. Only use optionIds from find_dishes with slotEligible true. Give each a short reason it fits.",
    parameters: {
      type: "object",
      properties: {
        optionIds: { type: "array", items: { type: "string" }, maxItems: 3 },
        why: { type: "array", items: { type: "string" }, description: "One short reason per option, same order, e.g. 'spicy, Rs 21 under budget'" },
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
        quantity: { type: "integer", minimum: 1, maximum: 5, description: "e.g. 2 when ordering for the student and a roommate" },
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
  {
    name: "get_slot_info",
    description: "Current state of the drop slot: time, cut-off, minutes left, orders joined, delivery fee now and if the student joins. Simulated for pilot.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_budget",
    description: "The student's weekly food budget, amount left and diet.",
    parameters: { type: "object", properties: {} },
  },
];

// ---------- helpers ----------

async function readCart(ctx: ToolCtx, addressId: string): Promise<CartView | null> {
  const cart = await readCartRaw(addressId);
  if (cart) {
    ctx.session.lastCart = cart;
    ctx.emit({ type: "cart", cart });
  }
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

const dropBrief = (slotId: string) => {
  const v = slotView(slotId);
  return {
    label: v.label,
    cutoff: v.cutoffLabel,
    minutesToCutoff: v.minutesToCutoff,
    status: v.status,
    ordersInSlot: v.ordersInSlot,
    deliveryFeeNow: v.fee,
    deliveryFeeIfYouJoin: v.feeIfYouJoin,
    ordersToFreeDelivery: v.toFree,
    simulated: true,
  };
};

// ---------- executors ----------

export async function runTool(name: string, args: Record<string, any>, ctx: ToolCtx): Promise<unknown> {
  const s = ctx.session;
  const slot = slotView(s.slotId);

  switch (name) {
    case "find_dishes": {
      const addressId = await hostelAddressId();
      const query = String(args.query ?? "").trim();
      if (!query) return { error: "query is required" };
      const maxPrice = typeof args.maxPrice === "number" && args.maxPrice > 0 ? args.maxPrice : null;
      const r = await searchSlotDishes({ addressId, query, maxPrice, vegOnly: !!args.vegOnly, maxEtaMinutes: slot.maxEtaMinutes });
      if (!r.ok) return { error: r.error };

      const options: DishOption[] = r.dishes.map((d) => {
        const opt: DishOption = { ...d, optionId: `o${s.nextOptionNo++}` };
        s.options.set(opt.optionId, opt);
        return opt;
      });
      return {
        query,
        maxPrice,
        found: r.found,
        makeTheSlot: options.filter((o) => o.slotEligible).length,
        slot: `${slot.label} drop for ${slot.hostelNames.join(" & ")} (restaurants must deliver in <= ${slot.maxEtaMinutes} min)`,
        candidates: options.slice(0, 8).map(brief),
      };
    }

    case "show_options": {
      const ids: string[] = Array.isArray(args.optionIds) ? args.optionIds : [];
      const why: string[] = Array.isArray(args.why) ? args.why : [];
      const chosen: DishOption[] = [];
      ids.forEach((id, i) => {
        const o = s.options.get(String(id));
        if (o && o.slotEligible === true && chosen.length < MAX_OPTIONS_SHOWN) {
          chosen.push({ ...o, why: why[i] ? String(why[i]).slice(0, 80) : undefined });
        }
      });
      if (!chosen.length) return { error: "None of those optionIds are slot-eligible results from find_dishes." };
      ctx.emit({ type: "options", options: chosen, note: args.note });
      return { shown: chosen.map((o) => o.optionId) };
    }

    case "add_to_drop": {
      const opt = s.options.get(String(args.optionId));
      if (!opt) return { error: `Unknown optionId ${args.optionId}. Use one from find_dishes.` };
      if (opt.slotEligible !== true) return { error: `${opt.restaurantName} can't deliver within the ${slot.label} slot.` };
      if (slot.status !== "open") return { error: `The ${slot.label} drop closed at ${slot.cutoffLabel}.` };
      if (opt.needsCustomisation) {
        return { error: `${opt.name} needs a size/variant choice, which this prototype can't make yet. Suggest a different dish.` };
      }
      const addressId = await hostelAddressId();
      const qty = Math.min(5, Math.max(1, Number(args.quantity ?? 1)));
      const current = await readCart(ctx, addressId);

      const otherRestaurant =
        !!current && current.items.length > 0 && !!current.restaurantId && current.restaurantId !== opt.restaurantId;
      if (otherRestaurant && !args.replaceCart) {
        return {
          needsConfirmation: true,
          message: `The cart already has ${current!.items.map((i) => i.name).join(", ")} from ${current!.restaurantName}. Swiggy carts hold one restaurant, so adding ${opt.name} replaces them. Ask the student first.`,
        };
      }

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
        drop: dropBrief(s.slotId),
      };
    }

    case "find_and_apply_best_coupon": {
      const addressId = await hostelAddressId();
      const cart = s.lastCart ?? (await readCart(ctx, addressId));
      if (!cart) return { applied: null, reason: "Could not read the cart." };
      const r = await applyBestCoupon(addressId, cart);
      if (r.applied) {
        s.lastCart = r.cart;
        ctx.emit({ type: "cart", cart: r.cart });
        return { applied: r.applied, title: r.title, discount: r.discount, toPay: r.cart.toPay, alreadyApplied: r.alreadyApplied };
      }
      return r;
    }

    case "view_cart": {
      const cart = await readCart(ctx, await hostelAddressId());
      return { cart: cartBrief(cart), drop: dropBrief(s.slotId) };
    }

    case "clear_cart": {
      const addressId = await hostelAddressId();
      const r = await callTool("flush_food_cart", { addressId });
      const cart = await readCart(ctx, addressId);
      if (cart) s.lastCart = cart;
      return r.ok ? { cleared: true } : { error: r.error };
    }

    case "get_slot_info":
      return dropBrief(s.slotId);

    case "get_budget":
      return budgetView();
  }
  return { error: `Unknown tool ${name}` };
}
