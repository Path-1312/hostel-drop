import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { clockView } from "@/lib/demo/clock";
import { budgetView, nextOpenSlot, profile, slotView, slotsFor } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?id=slotId -> one slot; no id -> the student's slots + next open one. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  const me = profile();
  try {
    return NextResponse.json({
      demoMode: config.demoMode,
      llm: process.env.LLM_PROVIDER || "anthropic",
      clock: clockView(),
      budget: budgetView(),
      slot: id ? slotView(id) : nextOpenSlot(me.hostelId),
      slots: slotsFor(me.hostelId),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
