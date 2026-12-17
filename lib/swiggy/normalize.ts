/**
 * Helpers that turn Swiggy MCP payloads into the small shapes the app uses.
 * Field names follow mcp.swiggy.com/builders/docs/reference/food/*.
 */

/**
 * Rupees from a Swiggy price. Some Swiggy APIs use paise; the MCP docs don't say.
 * Heuristic: a single hostel dish above Rs 1,500 is almost certainly paise.
 * CHECK against a recorded search_menu result and remove if prices are rupees.
 */
export function toRupees(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 1500 ? Math.round(n / 100) : Math.round(n * 100) / 100;
}

export interface MenuItem {
  menuItemId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number | null;
  isVeg: boolean | null;
  inStock: boolean;
  rating: number | null;
  isBestseller: boolean;
  imageUrl?: string;
  description?: string;
  /** true when the item needs a variant or add-on choice before it can go in a cart */
  needsCustomisation: boolean;
}

export function toMenuItem(raw: any): MenuItem | null {
  const menuItemId = raw?.menu_item_id ?? raw?.menuItemId ?? raw?.id;
  const restaurantId = raw?.restaurant_id ?? raw?.restaurantId;
  if (!menuItemId || !restaurantId) return null;
  const hasVariants =
    raw.hasVariants === true ||
    (Array.isArray(raw.variations) && raw.variations.length > 0) ||
    (Array.isArray(raw.variantsV2) && raw.variantsV2.length > 0);
  return {
    menuItemId: String(menuItemId),
    restaurantId: String(restaurantId),
    restaurantName: String(raw.restaurant_name ?? raw.restaurantName ?? "Restaurant"),
    name: String(raw.name ?? "Dish"),
    price: toRupees(raw.price),
    isVeg: typeof raw.isVeg === "boolean" ? raw.isVeg : typeof raw.is_veg === "boolean" ? raw.is_veg : null,
    // search_menu documents inStock as a number (0 = sold out); carts use in_stock booleans
    inStock: ![raw.inStock, raw.in_stock].some((v) => v === 0 || v === false || v === "0"),
    rating: typeof raw.rating === "number" ? raw.rating : raw.rating ? Number(raw.rating) || null : null,
    isBestseller: raw.isBestseller === true,
    imageUrl: typeof raw.imageUrl === "string" ? raw.imageUrl : undefined,
    description: typeof raw.description === "string" && raw.description.trim() ? raw.description.trim() : undefined,
    // add-ons are optional, so only variants force a choice
    needsCustomisation: hasVariants,
  };
}

export interface CartView {
  cartId: string | null;
  restaurantId: string | null;
  restaurantName: string | null;
  items: { menuItemId: string; name: string; quantity: number; total: number | null; isVeg: boolean | null; imageUrl?: string }[];
  itemCount: number;
  itemTotal: number | null;
  deliveryCharge: number | null;
  taxes: number | null;
  toPay: number | null;
  couponCode: string | null;
  /** > 0 only when a coupon is really applied (0 = merely suggested) */
  couponDiscount: number;
  simulated: boolean;
}

/** get_food_cart nests the cart at data.data; update/apply return it at data. */
export function toCartView(data: any, simulated = false): CartView {
  const c = data?.data && (data.data.items || data.data.pricing || data.data.cart_id) ? data.data : data ?? {};
  const pricing = c.pricing ?? {};
  const offers = c.offers ?? {};
  const items = Array.isArray(c.items) ? c.items : [];
  const discount = toRupees(offers.coupon_discount ?? pricing.coupon_discount) ?? 0;
  return {
    cartId: c.cart_id ?? null,
    restaurantId: c.restaurant?.id != null ? String(c.restaurant.id) : null,
    restaurantName: c.restaurant?.name ?? null,
    items: items.map((i: any) => ({
      menuItemId: String(i.menu_item_id ?? i.id ?? ""),
      name: String(i.name ?? "Item"),
      quantity: Number(i.quantity ?? 1),
      total: toRupees(i.final_price ?? i.total ?? i.subtotal),
      isVeg: typeof i.is_veg === "boolean" ? i.is_veg : i.is_veg === 1 || i.is_veg === "1" ? true : i.is_veg === 0 || i.is_veg === "0" ? false : null,
      ...(typeof i.imageUrl === "string" ? { imageUrl: i.imageUrl } : {}),
    })),
    itemCount: Number(c.item_count ?? items.reduce((a: number, i: any) => a + Number(i.quantity ?? 1), 0)),
    itemTotal: toRupees(pricing.item_total),
    deliveryCharge: toRupees(pricing.delivery_charge),
    taxes: toRupees(pricing.taxes_and_charges),
    toPay: toRupees(pricing.to_pay),
    couponCode: discount > 0 ? (offers.coupon_applied ?? null) : null,
    couponDiscount: discount,
    simulated: simulated || data?.simulated === true || c.simulated === true,
  };
}

export interface CouponView {
  code: string;
  title: string;
  description?: string;
  applicable: boolean;
}

export function toCoupons(data: any): CouponView[] {
  const out: CouponView[] = [];
  for (const section of data?.coupon_sections ?? []) {
    for (const c of section?.coupons ?? []) {
      const code = c.code ?? c.coupon_code ?? c.id;
      if (!code) continue;
      out.push({
        code: String(code),
        title: String(c.title ?? code),
        description: c.description ?? c.subtitle,
        applicable: c.applicable === true,
      });
    }
  }
  return out;
}
