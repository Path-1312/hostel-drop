/**
 * Hostel Drop's own pilot logic, surfaced for the demo: as the demo clock moves, slots
 * close and get batched into rider runs, and the student's phone gets notifications.
 * Each step is logged to the "Under the hood" rail as pilot logic (grey), so the video
 * shows clearly which parts are real Swiggy MCP calls and which are simulated for the pilot.
 */
import { DEMO_START, fmtTime, nowMin } from "./demo/clock";
import { traceEvent } from "./swiggy/mcp";
import { allSlots, epoch, hostel, myOrders, notify, orderView, slotView } from "./store";
import { runsSummary } from "./runs";

const g = globalThis as unknown as { __hdPilot?: { epoch: string; done: Set<string> } };

function once(key: string, fn: () => void) {
  const ep = epoch();
  if (!g.__hdPilot || g.__hdPilot.epoch !== ep) g.__hdPilot = { epoch: ep, done: new Set() };
  if (g.__hdPilot.done.has(key)) return;
  g.__hdPilot.done.add(key);
  fn();
}

/** Called on every phone poll: fires the clock-driven pilot events once each. */
export function pilotTick(at: number = nowMin()) {
  for (const s of allSlots()) {
    if (s.cutoff < DEMO_START) continue; // closed before tonight's demo started
    const v = slotView(s.id, at);
    if (!v.visible || v.status === "open") continue;
    once(`batched:${s.id}`, () => {
      const r = runsSummary(s.id, at);
      traceEvent(
        "pilot",
        "Batch dispatch",
        `${v.label} Drop closed at ${v.ordersInSlot} orders → ${r.runs} rider runs from ${r.kitchens} kitchens, ${r.tripsSaved} solo trips saved`,
        { slot: s.id, orders: v.ordersInSlot, runs: r.runs },
      );
      traceEvent("pilot", "Kitchen tickets", `Each kitchen gets one slot ticket, ready by ${fmtTime(s.time - 25)}, packed with hostel tags`);
    });
  }

  for (const o of myOrders()) {
    const v = orderView(o.id, at);
    if (!v) continue;
    if (v.refund > 0) {
      once(`refund:${o.id}`, () => {
        notify({
          title: `${v.slot.label} Drop is full`,
          body: `Delivery is now FREE for everyone. ₹${v.refund} is back in your Swiggy Money.`,
          href: `/order/${o.id}`,
        });
      });
    }
    if (v.slot.status === "picked") {
      once(`picked:${o.id}`, () => {
        notify({
          title: "Your Drop is on the way",
          body: `Rider picked up from ${v.slot.kitchens.length} kitchens. Reaching ${hostel(o.hostelId).name} at ${v.slot.label}.`,
          href: `/order/${o.id}`,
        });
      });
    }
    if (v.slot.status === "arriving" || v.slot.status === "done") {
      once(`arriving:${o.id}`, () => {
        notify({
          title: `Your Drop is at ${hostel(o.hostelId).name}`,
          body: `Meet the rider at the ${hostel(o.hostelId).dropPoint}. Your OTP is ${o.otp}.`,
          href: `/order/${o.id}`,
        });
      });
    }
  }
}

