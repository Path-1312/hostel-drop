import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { listSlots, slotSnapshot } from "@/lib/slots";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    demoMode: config.demoMode,
    llm: process.env.LLM_PROVIDER || "anthropic",
    slots: listSlots().map(slotSnapshot),
  });
}
