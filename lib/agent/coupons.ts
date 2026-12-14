/** fetch_food_coupons -> apply_food_coupon; a coupon counts only if the cart shows a discount > 0. */
import { callTool } from "../swiggy/mcp";
import { toCartView, toCoupons, type CartView } from "../swiggy/normalize";

export type CouponResult =
  | { applied: string; title?: string; discount: number; cart: CartView; alreadyApplied?: boolean }
  | { applied: null; reason: string };

export async function applyBestCoupon(addressId: string, cart: CartView): Promise<CouponResult> {
  if (!cart.restaurantId || !cart.items.length) return { applied: null, reason: "Cart is empty." };
  if (cart.couponDiscount > 0 && cart.couponCode) {
    return { applied: cart.couponCode, discount: cart.couponDiscount, cart, alreadyApplied: true };
  }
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
    if (after.couponDiscount > 0) {
      const merged: CartView = {
        ...after,
        items: after.items.length ? after.items : cart.items,
        restaurantId: after.restaurantId ?? cart.restaurantId,
        restaurantName: after.restaurantName ?? cart.restaurantName,
      };
      return { applied: coupon.code, title: coupon.title, discount: after.couponDiscount, cart: merged };
    }
  }
  return { applied: null, reason: "Coupons were suggested but none gave a discount on this cart." };
}

export async function readCart(addressId: string): Promise<CartView | null> {
  const r = await callTool("get_food_cart", { addressId });
  if (!r.ok) return null;
  return toCartView(r.data, r.source === "simulated");
}
