import { NextResponse } from "next/server";
import { compare, paymentMethodNames } from "@/lib/checkout";
import { readCart } from "@/lib/agent/coupons";
import { hostelAddressId } from "@/lib/swiggy/address";
import { callTool } from "@/lib/swiggy/mcp";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";
import { slotView } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S4: real cart (get_food_cart) + payment options (get_payment_options, shown only) + Drop maths. */
export async function GET(req: Request) {
  const slotId = new URL(req.url).searchParams.get("slot") || "dinner-2045";
  try {
    const slot = slotView(slotId);
    const addressId = await hostelAddressId();
    const [cart, pay] = await Promise.all([
      readCart(addressId),
      callTool("get_payment_options", { addressId }),
    ]);
    return NextResponse.json({
      slot,
      cart,
      comparison: cart && cart.items.length ? compare(cart, slot.feeIfYouJoin) : null,
      payment: pay.ok
        ? { methods: paymentMethodNames(pay.data), source: pay.source }
        : { methods: [], error: pay.error },
    });
  } catch (e) {
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}
