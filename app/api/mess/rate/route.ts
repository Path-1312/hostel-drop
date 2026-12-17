import { NextResponse } from "next/server";
import { profile, rateMess, nextOpenSlot, slotsFor } from "@/lib/store";
import { traceEvent } from "@/lib/swiggy/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { stars } -> updated Mess Pulse (average + forecast) and slots (an extra slot may open). */
export async function POST(req: Request) {
  const { stars } = (await req.json()) as { stars?: number };
  if (!stars || stars < 1 || stars > 5) return NextResponse.json({ error: "stars must be 1-5" }, { status: 400 });
  const me = profile();
  const mess = rateMess(me.hostelId, stars);
  const slots = slotsFor(me.hostelId);
  const extra = slots.find((x) => x.extra);
  traceEvent(
    "pilot",
    "Mess Pulse",
    `${mess.hostelName} dinner now ${mess.avgRating.toFixed(1)}★ (${mess.ratingCount} ratings) → forecast ~${mess.forecast.rounded} skip-the-mess orders` +
      (extra ? `, above 25 → ${extra.label} Drop opened` : "") +
      (mess.forecast.preAlertKitchens ? ", kitchens pre-alerted" : ""),
    { formula: mess.forecast.explain },
  );
  return NextResponse.json({ mess, nextSlot: nextOpenSlot(me.hostelId), slots: slotsFor(me.hostelId) });
}
