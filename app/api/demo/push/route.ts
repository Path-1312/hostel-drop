import { NextResponse } from "next/server";
import { hostel, messView, nextOpenSlot, notify, profile } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Presenter panel: send tonight's Mess Pulse notification to the phone now. */
export async function POST() {
  const p = profile();
  const h = hostel(p.hostelId);
  const mess = messView(p.hostelId);
  const slot = nextOpenSlot(p.hostelId);
  const push = notify({
    title: `${mess.items[0]} at ${h.name} mess tonight?`,
    body: slot
      ? `The ${slot.label} Drop is open: ${slot.ordersInSlot} joined, ₹${slot.fee} delivery. Rate dinner and see what's cooking nearby.`
      : "Rate tonight's dinner in one tap.",
    href: p.verified ? "/drop" : "/verify",
  });
  return NextResponse.json({ push });
}
