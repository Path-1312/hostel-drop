import { NextResponse } from "next/server";
import { beginLogin } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts Swiggy sign-in (phone + OTP on Swiggy's page). */
export async function GET() {
  try {
    const url = await beginLogin();
    return NextResponse.redirect(url);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
