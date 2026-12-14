import { NextResponse } from "next/server";
import { callTool, getTrace, clearTrace } from "@/lib/swiggy/mcp";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Dev endpoint for the /dev page. Read-only tools only: cart writes go through
 * Drop Buddy (Step 2), and orders are never placed from here.
 */
const READ_ONLY = new Set([
  "get_addresses",
  "search_restaurants",
  "search_menu",
  "get_restaurant_menu",
  "get_food_cart",
  "fetch_food_coupons",
  "get_food_orders",
  "get_payment_options",
]);

export async function POST(req: Request) {
  const { tool, args } = (await req.json()) as { tool: string; args?: Record<string, unknown> };
  if (!READ_ONLY.has(tool)) {
    return NextResponse.json(
      { ok: false, error: `${tool} is not allowed from the dev page` },
      { status: 400 },
    );
  }
  try {
    const r = await callTool(tool, args ?? {});
    return NextResponse.json({
      ok: r.ok,
      ms: r.ms,
      source: r.source,
      fixtureMatch: r.fixtureMatch,
      error: r.error,
      data: r.data,
      summary: r.summary,
    });
  } catch (e) {
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { ok: false, needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ trace: getTrace() });
}

export async function DELETE() {
  clearTrace();
  return NextResponse.json({ ok: true });
}
