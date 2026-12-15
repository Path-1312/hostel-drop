import { NextResponse } from "next/server";
import { simulateOthers } from "@/lib/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Demo: hand over the other students' orders at a stop (their OTPs are on their phones). */
export async function POST(req: Request) {
  const { runId, hostelId } = (await req.json()) as { runId?: string; hostelId?: string };
  if (!runId || !hostelId) return NextResponse.json({ error: "runId and hostelId are required" }, { status: 400 });
  return NextResponse.json(simulateOthers(runId, hostelId));
}
