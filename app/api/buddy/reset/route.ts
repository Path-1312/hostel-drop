import { NextResponse } from "next/server";
import { dropSession } from "@/lib/agent/session";
import { clearTrace } from "@/lib/swiggy/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Forget the chat (the Swiggy cart itself is cleared by asking Drop Buddy to "start over"). */
export async function POST(req: Request) {
  const { sessionId } = (await req.json().catch(() => ({}))) as { sessionId?: string };
  if (sessionId) dropSession(sessionId);
  clearTrace();
  return NextResponse.json({ ok: true });
}
