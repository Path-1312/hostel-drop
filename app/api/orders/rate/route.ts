import { NextResponse } from "next/server";
import { rateOrder } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { id, food, drop, rider } = (await req.json()) as {
    id: string;
    food?: number;
    drop?: number;
    rider?: number;
  };
  try {
    return NextResponse.json({ rating: rateOrder(id, { food, drop, rider }) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
