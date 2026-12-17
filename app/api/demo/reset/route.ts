import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { resetClock, clockView } from "@/lib/demo/clock";
import { resetStore } from "@/lib/store";
import { dropAllSessions } from "@/lib/agent/session";
import { clearPicks } from "@/lib/picks";
import { resetDemoCart } from "@/lib/swiggy/demoCart";
import { callTool, clearTrace } from "@/lib/swiggy/mcp";
import { hostelAddressId } from "@/lib/swiggy/address";
import { clearRestaurantCache } from "@/lib/restaurants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Back to 7:30 PM: seeded slots, no orders, empty cart, fresh chats. */
export async function POST() {
  resetClock();
  resetStore();
  dropAllSessions();
  clearPicks();
  resetDemoCart();
  clearRestaurantCache(); // so the rail shows the restaurant calls again on a fresh take
  let cartCleared = true;
  if (!config.demoMode) {
    // the Swiggy cart is real on the team account: empty it too
    try {
      const r = await callTool("flush_food_cart", { addressId: await hostelAddressId() });
      cartCleared = r.ok;
    } catch {
      cartCleared = false;
    }
  }
  clearTrace();
  return NextResponse.json({ ok: true, clock: clockView(), cartCleared });
}
