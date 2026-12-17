import { NextResponse } from "next/server";
import { traceEvent } from "@/lib/swiggy/mcp";
import { hostel, messView, nextOpenSlot, notify, verifyStudent } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * S1: Swiggy Student Rewards check + hostel. Simulated for pilot: Swiggy MCP has no
 * Student Rewards tool, so the college-email OTP step is a mock-up of the real flow.
 * POST { step: "email" } | { step: "otp" } | { step: "hostel", hostelId }
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { step?: string; hostelId?: string };
  if (body.step === "email") {
    traceEvent("pilot", "Student Rewards", "College email code sent (simulated: no Student Rewards tool in MCP)");
    return NextResponse.json({ ok: true });
  }
  if (body.step === "otp") {
    traceEvent("pilot", "Student Rewards", "Verified as an IIT Gandhinagar student (simulated)");
    return NextResponse.json({ ok: true });
  }
  if (body.step === "hostel" && body.hostelId) {
    try {
      const p = verifyStudent(body.hostelId);
      const h = hostel(p.hostelId);
      traceEvent("pilot", "Hostel Drop unlocked", `${h.name} · Drop spot: ${h.dropPoint}`);
      // the evening's trigger: tonight's mess menu + the open Drop, shortly after unlocking
      const mess = messView(p.hostelId);
      const slot = nextOpenSlot(p.hostelId);
      if (slot) {
        notify(
          {
            title: `${mess.items[0]} at ${h.name} mess tonight?`,
            body: `The ${slot.label} Drop is open: ${slot.ordersInSlot} joined, ₹${slot.fee} delivery. Rate dinner and see what's cooking nearby.`,
            href: "/drop",
          },
          { key: "mess-pulse", delayMs: 2500 },
        );
      }
      return NextResponse.json({ ok: true, hostel: h });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
    }
  }
  return NextResponse.json({ ok: false, error: "unknown step" }, { status: 400 });
}
