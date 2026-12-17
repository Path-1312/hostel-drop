import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { clockView } from "@/lib/demo/clock";
import { budgetView, hostel, messView, myOrders, nextOpenSlot, orderView, profile, slotsFor } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S2 Home state. No MCP calls here (picks are /api/home/picks), so it's cheap to poll. */
export async function GET() {
  const me = profile();
  const active = myOrders()
    .map((o) => orderView(o.id))
    .filter((v) => v && v.slot.status !== "done")
    .at(-1);
  return NextResponse.json({
    demoMode: config.demoMode,
    clock: clockView(),
    hostelId: me.hostelId,
    hostel: hostel(me.hostelId),
    verified: me.verified,
    budget: budgetView(),
    mess: messView(me.hostelId),
    nextSlot: nextOpenSlot(me.hostelId),
    slots: slotsFor(me.hostelId),
    activeOrder: active
      ? { id: active.order.id, slotLabel: active.slot.label, status: active.slot.status, otp: active.order.otp }
      : null,
  });
}
