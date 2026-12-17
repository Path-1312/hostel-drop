import { NextResponse } from "next/server";
import { readCart } from "@/lib/agent/coupons";
import { hostelAddressId } from "@/lib/swiggy/address";
import { callTool, traceEvent } from "@/lib/swiggy/mcp";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";
import { joinSlot, JoinError, slotView } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Join Drop (dry run, brief section 5): re-read the real cart from Swiggy, save it as the
 * order's cartSnapshot, then empty the Swiggy cart. place_food_order is NOT called.
 */
export async function POST(req: Request) {
  const { slotId } = (await req.json().catch(() => ({}))) as { slotId?: string };
  if (!slotId) return NextResponse.json({ error: "slotId is required" }, { status: 400 });
  try {
    const before = slotView(slotId).ordersInSlot;
    const addressId = await hostelAddressId();
    const cart = await readCart(addressId);
    if (!cart) return NextResponse.json({ error: "Couldn't read your Swiggy cart." }, { status: 502 });
    const order = joinSlot(slotId, cart);
    const after = slotView(slotId);
    traceEvent(
      "pilot",
      "Joined Drop",
      `Order ${after.ordersInSlot}/15 in the ${after.label} Drop · delivery ₹${order.feeAtJoin}${after.fee === 0 ? " · Drop full, FREE for everyone" : ""}`,
      { orderId: order.id, otp: order.otp },
    );
    traceEvent("pilot", "place_food_order", "Not called: joining is a dry run. The cart was saved on the Drop order instead.");
    const flushed = await callTool("flush_food_cart", { addressId });
    return NextResponse.json({
      orderId: order.id,
      ordersBefore: before,
      slot: slotView(slotId),
      dryRun: true,
      cartFlushed: flushed.ok,
    });
  } catch (e) {
    if (e instanceof JoinError) return NextResponse.json({ error: e.message }, { status: 400 });
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}
