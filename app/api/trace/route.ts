import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { getTrace, traceEpoch } from "@/lib/swiggy/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The "Under the hood" rail: trace entries after ?since=id. A new epoch means the trace was cleared. */
export async function GET(req: Request) {
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  const host = (() => {
    try {
      return new URL(config.mcpBase).host;
    } catch {
      return config.mcpBase;
    }
  })();
  return NextResponse.json({
    epoch: traceEpoch(),
    demoMode: config.demoMode,
    sim: config.swiggySim,
    mcpHost: host,
    entries: getTrace().filter((e) => e.id > since),
  });
}
