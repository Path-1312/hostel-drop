import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { authStatus } from "@/lib/swiggy/oauth";
import { listTools } from "@/lib/swiggy/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ?check=1 also makes one real MCP call, so "connected" means the token actually works. */
export async function GET(req: Request) {
  const s = authStatus();
  let check: { tokenWorks: boolean; tokenError?: string } | undefined;
  if (new URL(req.url).searchParams.get("check") && s.signedIn && !config.demoMode) {
    try {
      const tools = await listTools("food");
      check = { tokenWorks: tools.length > 0, tokenError: tools.length ? undefined : "tools/list returned no tools" };
    } catch (e) {
      check = { tokenWorks: false, tokenError: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({
    ...s,
    ...check,
    demoMode: config.demoMode,
    recordFixtures: config.recordFixtures,
    allowRealOrder: config.allowRealOrder,
  });
}
