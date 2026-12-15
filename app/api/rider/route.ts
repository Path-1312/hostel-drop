import { NextResponse } from "next/server";
import { clockView } from "@/lib/demo/clock";
import { buildRuns, runsSummary } from "@/lib/runs";
import { myOrders, slotView } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S6: GET ?slot=&run= -> the slot's rider runs (planned at cut-off) and one run in detail. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const slotId = u.searchParams.get("slot") || myOrders().at(-1)?.slotId || "dinner-2045";
  try {
    const slot = slotView(slotId);
    const runs = buildRuns(slotId);
    const wanted = u.searchParams.get("run");
    const run = runs.find((r) => r.id === wanted) ?? runs.find((r) => r.hasMine) ?? runs[0] ?? null;
    return NextResponse.json({
      clock: clockView(),
      slot,
      planned: runs.length > 0,
      summary: runsSummary(slotId),
      runs: runs.map((r) => ({ id: r.id, index: r.index, riderName: r.riderName, orders: r.orders.length, bags: r.bags, hasMine: r.hasMine })),
      run,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
