import { NextResponse } from "next/server";
import type { SwiggyServer } from "@/lib/config";
import { listTools } from "@/lib/swiggy/mcp";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const server = (new URL(req.url).searchParams.get("server") || "food") as SwiggyServer;
  try {
    const tools = await listTools(server);
    return NextResponse.json({ ok: true, server, count: tools.length, tools });
  } catch (e) {
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { ok: false, needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}
