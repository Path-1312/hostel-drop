import { NextResponse } from "next/server";
import { slotPicks } from "@/lib/picks";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const slotId = new URL(req.url).searchParams.get("slot");
  if (!slotId) return NextResponse.json({ picks: [], error: "slot is required" }, { status: 400 });
  try {
    const r = await slotPicks(slotId);
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json(
      { picks: [], needsLogin: e instanceof SwiggyAuthError, error: e instanceof Error ? e.message : String(e) },
      { status: e instanceof SwiggyAuthError ? 401 : 502 },
    );
  }
}
