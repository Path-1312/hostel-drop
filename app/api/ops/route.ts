import { NextResponse } from "next/server";
import { opsView } from "@/lib/opsDashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S7: ops numbers computed from the seeded slots (simulated for pilot). */
export async function GET() {
  return NextResponse.json(opsView());
}
