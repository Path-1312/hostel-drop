import { NextResponse } from "next/server";
import { clockView } from "@/lib/demo/clock";
import { orderView, myOrders, hostel, handover } from "@/lib/store";
import { buildRuns, runsSummary } from "@/lib/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?id= -> S5 order status (driven by the demo clock); no id -> the latest order. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || myOrders().at(-1)?.id;
  const v = id ? orderView(id) : null;
  if (!v) return NextResponse.json({ error: "No Drop order yet." }, { status: 404 });
  const myRun = buildRuns(v.order.slotId).find((r) => r.orders.some((o) => o.id === v.order.id)) ?? null;
  return NextResponse.json({
    ...v,
    clock: clockView(),
    dropPoint: hostel(v.order.hostelId).dropPoint,
    runs: runsSummary(v.order.slotId),
    myRun: myRun && { id: myRun.id, index: myRun.index, riderName: myRun.riderName, pickups: myRun.stops.filter((s) => s.kind === "pickup").length },
    handedOver: handover(v.order.id),
  });
}
