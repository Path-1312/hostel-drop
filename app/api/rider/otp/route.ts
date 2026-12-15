import { NextResponse } from "next/server";
import { verifyOtp } from "@/lib/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { runId, hostelId, otp } -> hand over the order whose OTP matches at that stop. */
export async function POST(req: Request) {
  const { runId, hostelId, otp } = (await req.json()) as { runId?: string; hostelId?: string; otp?: string };
  if (!runId || !hostelId || !otp) return NextResponse.json({ ok: false, reason: "runId, hostelId and otp are required" }, { status: 400 });
  const r = verifyOtp(runId, hostelId, otp);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
