/**
 * One plain-English line per Swiggy MCP call, for the "Under the hood" rail next to the
 * phone. Built from the call's args and parsed result, so it says what really came back.
 */
import { toCartView, toCoupons, toRupees } from "./normalize";

const n = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const rs = (v: number | null | undefined) => (v == null ? "" : `₹${Math.round(v)}`);
const q = (a: Record<string, unknown>) => (a.query ? `"${String(a.query)}"` : "");

export function describeCall(
  tool: string,
  args: Record<string, unknown>,
  r: { ok: boolean; data: any; error?: string },
): string {
  if (!r.ok) return r.error ? r.error.slice(0, 140) : "Call failed";
  const d = r.data ?? {};
  try {
    switch (tool) {
      case "get_addresses": {
        const count = n(d.addresses);
        return `Resolved the hostel's saved delivery address (${count} saved)`;
      }
      case "search_restaurants": {
        const list: any[] = d.restaurants ?? [];
        const within = list.filter((x) => typeof x?.deliveryTimeMinutes === "number" && x.deliveryTimeMinutes <= 45).length;
        return `${q(args)} near the hostel → ${list.length} restaurants, ${within} can deliver in ≤45 min`;
      }
      case "search_menu": {
        const items: any[] = d.items ?? [];
        return `${q(args)}${args.vegFilter === 1 ? " (veg)" : ""} → ${items.length} dishes from ${new Set(items.map((i) => i?.restaurant_id)).size} restaurants`;
      }
      case "get_restaurant_menu": {
        const cats: any[] = d.categories ?? [];
        const dishes = cats.reduce(
          (a, c) => a + n(c?.items) + (c?.subcategories ?? []).reduce((b: number, s: any) => b + n(s?.items), 0),
          0,
        );
        return `Menu for ${d.restaurant?.name ?? "restaurant"} → ${cats.length} categories, ${dishes} dishes`;
      }
      case "update_food_cart":
      case "get_food_cart":
      case "flush_food_cart": {
        const c = toCartView(d);
        if (!c.items.length) return tool === "flush_food_cart" ? "Cart emptied: the order now lives in the Drop" : "Cart is empty";
        const items = c.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
        return `${tool === "update_food_cart" ? "Cart set to" : "Cart:"} ${items}${c.toPay != null ? ` · to pay ${rs(c.toPay)}` : ""}`;
      }
      case "fetch_food_coupons": {
        const all = toCoupons(d);
        return `${all.length} coupons, ${all.filter((c) => c.applicable).length} apply to this cart`;
      }
      case "apply_food_coupon": {
        const c = toCartView(d);
        const disc = c.couponDiscount || toRupees(d?.data?.pricing?.coupon_discount) || 0;
        return disc > 0 ? `Applied ${String(args.couponCode)} → −${rs(disc)}` : `${String(args.couponCode)} gave no discount`;
      }
      case "get_payment_options": {
        const names = (d.allMethods ?? []).map((m: any) => m?.displayName ?? m?.groupName).filter(Boolean);
        return `Payment methods: ${names.slice(0, 3).join(", ") || "loaded"} (shown, not used)`;
      }
      case "track_food_order":
        return `${n(d.orders)} active orders`;
    }
  } catch {
    /* fall through */
  }
  return "OK";
}
