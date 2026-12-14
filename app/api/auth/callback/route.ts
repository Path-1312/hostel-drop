import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { finishLogin } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Swiggy redirects here with ?code&state after phone + OTP. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = new URL("/dev", config.appUrl);
  const err = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (err || !code || !state) {
    back.searchParams.set("auth", "error");
    back.searchParams.set("msg", err || "Missing code or state");
    return NextResponse.redirect(back);
  }
  try {
    await finishLogin(code, state);
    back.searchParams.set("auth", "ok");
  } catch (e) {
    back.searchParams.set("auth", "error");
    back.searchParams.set("msg", e instanceof Error ? e.message : String(e));
  }
  return NextResponse.redirect(back);
}
