import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { authStatus } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ...authStatus(),
    demoMode: config.demoMode,
    recordFixtures: config.recordFixtures,
    allowRealOrder: config.allowRealOrder,
  });
}
