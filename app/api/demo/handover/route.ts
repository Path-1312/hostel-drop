import { NextResponse } from "next/server";
import { setTime, nowMin } from "@/lib/demo/clock";
import { buildRuns, simulateOthers, verifyOtp } from "@/lib/runs";
import { myOrders, rawSlot } from "@/lib/store";
import { traceEvent } from "@/lib/swiggy/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Presenter panel: the rider reaches the student's hostel and types the OTP the student
 * shows (the rider app's step, simulated for pilot). Moves the clock to the drop if needed.
 */
export async function POST() {
  const o = myOrders().at(-1);
  if (!o) return NextResponse.json({ ok: false, reason: "No Drop order yet." }, { status: 400 });
  const slot = rawSlot(o.slotId);
  const dropAt = o.hostelId === "A" ? slot.time - 2 : slot.time + 1;
  if (nowMin() < dropAt) setTime(dropAt);
  const run = buildRuns(o.slotId).find((r) => r.orders.some((x) => x.id === o.id));
  if (!run) return NextResponse.json({ ok: false, reason: "Runs not planned yet." }, { status: 400 });
  const r = verifyOtp(run.id, o.hostelId, o.otp);
  const others = simulateOthers(run.id, o.hostelId);
  if (r.ok) traceEvent("pilot", "Hand-off", `Rider entered OTP ${o.otp} at the hostel entrance → your bag handed over (+${others.handedOver} classmates)`);
  return NextResponse.json(r);
}
