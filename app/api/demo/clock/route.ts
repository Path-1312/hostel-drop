import { NextResponse } from "next/server";
import { advance, clockView, setSpeed, setTime } from "@/lib/demo/clock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(clockView());
}

/** POST { action: "speed", value } | { action: "advance", value: minutes } | { action: "set", value: minutes } */
export async function POST(req: Request) {
  const { action, value } = (await req.json()) as { action: string; value?: number };
  if (action === "speed") setSpeed(Number(value ?? 0));
  else if (action === "advance") advance(Number(value ?? 5));
  else if (action === "set" && typeof value === "number") setTime(value);
  else return NextResponse.json({ error: "unknown action" }, { status: 400 });
  return NextResponse.json(clockView());
}
