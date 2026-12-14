import { NextResponse } from "next/server";
import { applyBestCoupon, readCart } from "@/lib/agent/coupons";
import { hostelAddressId } from "@/lib/swiggy/address";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S4 "Find best coupon": fetch_food_coupons -> apply_food_coupon. */
export async function POST() {
  try {
    const addressId = await hostelAddressId();
    const cart = await readCart(addressId);
    if (!cart) return NextResponse.json({ applied: null, reason: "Could not read the cart." });
    const r = await applyBestCoupon(addressId, cart);
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ applied: null, reason: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
