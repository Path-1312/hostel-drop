import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { clockView } from "@/lib/demo/clock";
import { pilotTick } from "@/lib/pilot";
import { epoch, hostel, hostels, IITGN_HOSTELS, latestPush, myOrders, orderView, profile } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Polled by the phone frame: who the student is, the demo time, and the latest notification. */
export async function GET() {
  pilotTick();
  const p = profile();
  const live = hostels();
  const active = myOrders()
    .map((o) => orderView(o.id))
    .filter((v) => v && !(v.slot.status === "done"))
    .at(-1);
  return NextResponse.json({
    epoch: epoch(),
    demoMode: config.demoMode,
    sim: config.swiggySim,
    clock: clockView(),
    profile: { name: p.name, email: p.email, verified: p.verified, hostelId: p.hostelId },
    hostel: hostel(p.hostelId),
    campusHostels: IITGN_HOSTELS.map((name) => {
      const h = live.find((x) => x.name === name);
      return { name, id: h?.id ?? null, live: !!h };
    }),
    push: latestPush(),
    activeOrder: active
      ? { id: active.order.id, slotLabel: active.slot.label, status: active.slot.status, otp: active.order.otp }
      : null,
  });
}
