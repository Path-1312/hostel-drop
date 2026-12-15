/**
 * Rider runs (S6): SIMULATED FOR PILOT. Real batching/dispatch is out of scope (brief
 * section 3), so this is a simple, explainable plan: at cut-off the slot's orders are
 * split into runs of up to 4 (deck slide 4: 4 orders per trip), round-robin by join
 * order. Each run picks up from its kitchens, then drops at Hostel A, then Hostel B.
 */
import { nowMin, fmtTime } from "./demo/clock";
import {
  rawSlot,
  slotOrders,
  slotStatus,
  hostel,
  handover,
  markHandedOver,
  type SlotOrder,
} from "./store";
import {
  BASELINE_COST_PER_ORDER,
  POOLED_TRIP_MULTIPLIER,
  EXTRA_STOP_COST,
  CAMPUS_ASSUMPTIONS,
} from "./logic/ops";

export const ORDERS_PER_RUN = 4;
export const MAX_PER_RUN = 5;
const HOSTEL_ORDER = ["A", "B"];

export interface RunStop {
  kind: "pickup" | "drop";
  name: string; // kitchen or hostel name
  hostelId?: string;
  at: number;
  atLabel: string;
  orders: (SlotOrder & { handedOverAt: number | null; handedBy: "otp" | "simulated" | null })[];
  bags: number;
  done: boolean;
}

export interface RiderRun {
  id: string;
  slotId: string;
  index: number; // 1-based
  riderName: string;
  orders: SlotOrder[];
  stops: RunStop[];
  bags: number;
  hasMine: boolean;
  pickedUpAt: number; // last pickup
  earnings: ReturnType<typeof runEarnings>;
}

const RIDERS = ["Ramesh K.", "Imran S.", "Deepak P.", "Suresh M.", "Vikram R.", "Arif K."];

/** Model payout for one pooled run, from the slide-4 cost assumptions (illustrative). */
export function runEarnings(orders: number) {
  const trip = BASELINE_COST_PER_ORDER * POOLED_TRIP_MULTIPLIER; // Rs 87
  const extra = EXTRA_STOP_COST * orders; // Rs 6 per order
  const total = trip + extra;
  const runMinutes = CAMPUS_ASSUMPTIONS.minutesPerSoloTrip * POOLED_TRIP_MULTIPLIER; // 37.5
  const soloMinutes = CAMPUS_ASSUMPTIONS.minutesPerSoloTrip * orders;
  const soloTotal = BASELINE_COST_PER_ORDER * orders;
  return {
    trip,
    extra,
    total,
    runMinutes,
    perHour: (total / runMinutes) * 60,
    solo: { trips: orders, total: soloTotal, minutes: soloMinutes, perHour: (soloTotal / soloMinutes) * 60 },
  };
}

/** Runs for a slot. Before cut-off the plan isn't made yet, so this returns []. */
export function buildRuns(slotId: string, at: number = nowMin()): RiderRun[] {
  const slot = rawSlot(slotId);
  if (at < slot.cutoff) return [];
  const orders = slotOrders(slotId, at);
  if (!orders.length) return [];

  // ~4 orders per run (slide 4), never more than 5 (brief: one rider carries 4-5)
  const n = Math.max(1, Math.round(orders.length / ORDERS_PER_RUN), Math.ceil(orders.length / MAX_PER_RUN));
  // Simple greedy plan (not a dispatch algorithm): put each order in the run that doesn't
  // yet visit its kitchen and still needs an order for its hostel. Runs end up with several
  // kitchens and both hostels: the batching the video shows.
  const cap = Math.ceil(orders.length / n);
  const perHostel = (h: string) => Math.ceil(orders.filter((o) => o.hostelId === h).length / n);
  const groups: SlotOrder[][] = Array.from({ length: n }, () => []);
  const queue = [...orders.filter((o) => o.mine), ...orders.filter((o) => !o.mine)];
  for (const o of queue) {
    let best = -1;
    let bestScore = -Infinity;
    groups.forEach((g, i) => {
      if (g.length >= cap) return;
      const score =
        (g.some((x) => x.restaurant === o.restaurant) ? -10 : 0) +
        (g.filter((x) => x.hostelId === o.hostelId).length < perHostel(o.hostelId) ? 3 : -3) -
        g.length * 0.1;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    groups[best].push(o);
  }
  for (const g of groups) g.sort((a, b) => a.joinAt - b.joinAt);

  // pickups happen in the window between "cooking" and "picked up" (8:12 -> 8:20 for the 8:45 drop)
  const winStart = slot.cutoff + 12;
  const winEnd = slot.time - 25;
  const dropAt: Record<string, number> = { A: slot.time - 2, B: slot.time + 1 };

  return groups.map((group, r) => {
    const kitchens = [...new Set(group.map((o) => o.restaurant))];
    const offset = Math.min(r, Math.max(0, winEnd - winStart - 1));
    const span = winEnd - winStart - offset;
    const withHandover = (o: SlotOrder) => {
      const h = handover(o.id);
      return { ...o, handedOverAt: h?.at ?? null, handedBy: h?.by ?? null };
    };
    const pickups: RunStop[] = kitchens.map((k, j) => {
      const t = winStart + offset + (kitchens.length === 1 ? span : (span * j) / (kitchens.length - 1));
      const os = group.filter((o) => o.restaurant === k);
      return {
        kind: "pickup",
        name: k,
        at: t,
        atLabel: fmtTime(t),
        orders: os.map(withHandover),
        bags: os.reduce((a, o) => a + o.bags, 0),
        done: at >= t,
      };
    });
    const drops: RunStop[] = HOSTEL_ORDER.filter((h) => group.some((o) => o.hostelId === h)).map((h) => {
      const os = group.filter((o) => o.hostelId === h);
      return {
        kind: "drop",
        name: hostel(h).name,
        hostelId: h,
        at: dropAt[h],
        atLabel: fmtTime(dropAt[h]),
        orders: os.map(withHandover),
        bags: os.reduce((a, o) => a + o.bags, 0),
        done: os.every((o) => handover(o.id)),
      };
    });
    return {
      id: `${slotId}-run${r + 1}`,
      slotId,
      index: r + 1,
      riderName: RIDERS[(r + slot.time) % RIDERS.length],
      orders: group,
      stops: [...pickups, ...drops],
      bags: group.reduce((a, o) => a + o.bags, 0),
      hasMine: group.some((o) => o.mine),
      pickedUpAt: pickups.length ? pickups[pickups.length - 1].at : winEnd,
      earnings: runEarnings(group.length),
    };
  });
}

export function runsSummary(slotId: string, at: number = nowMin()) {
  const runs = buildRuns(slotId, at);
  const orders = runs.reduce((a, r) => a + r.orders.length, 0);
  return {
    runs: runs.length,
    pickedUp: runs.filter((r) => at >= r.pickedUpAt).length,
    orders,
    tripsSaved: orders - runs.length,
    kitchens: new Set(runs.flatMap((r) => r.orders.map((o) => o.restaurant))).size,
  };
}

export type OtpResult =
  | { ok: true; orderId: string; userName: string; mine: boolean; bags: number; alreadyHandedOver: boolean }
  | { ok: false; reason: string };

/** Rider types the student's OTP at a hostel stop. Only works once the run reaches that hostel. */
export function verifyOtp(runId: string, hostelId: string, otp: string, at: number = nowMin()): OtpResult {
  const run = findRun(runId, at);
  if (!run) return { ok: false, reason: "Unknown run." };
  const stop = run.stops.find((s) => s.kind === "drop" && s.hostelId === hostelId);
  if (!stop) return { ok: false, reason: "This run has no orders for that hostel." };
  if (at < stop.at - 1) return { ok: false, reason: `Not at ${stop.name} yet (arrives ${stop.atLabel}).` };
  const code = otp.replace(/\D/g, "");
  if (code.length !== 4) return { ok: false, reason: "Enter the 4-digit OTP." };
  const o = stop.orders.find((x) => x.otp === code);
  if (!o) return { ok: false, reason: "OTP doesn't match any order at this stop." };
  const already = !!handover(o.id);
  markHandedOver(o.id, at, "otp");
  return { ok: true, orderId: o.id, userName: o.mine ? "You" : o.userName, mine: o.mine, bags: o.bags, alreadyHandedOver: already };
}

/** Demo helper: hand over everyone else's orders at a stop (their OTPs live on their phones). */
export function simulateOthers(runId: string, hostelId: string, at: number = nowMin()) {
  const run = findRun(runId, at);
  const stop = run?.stops.find((s) => s.kind === "drop" && s.hostelId === hostelId);
  if (!run || !stop) return { handedOver: 0 };
  if (at < stop.at - 1) return { handedOver: 0, reason: `Not at ${stop.name} yet.` };
  let n = 0;
  for (const o of stop.orders) {
    if (!o.mine && !handover(o.id)) {
      markHandedOver(o.id, at, "simulated");
      n++;
    }
  }
  return { handedOver: n };
}

export function findRun(runId: string, at: number = nowMin()) {
  const slotId = runId.replace(/-run\d+$/, "");
  try {
    return buildRuns(slotId, at).find((r) => r.id === runId) ?? null;
  } catch {
    return null;
  }
}

export function slotIsPlanned(slotId: string, at: number = nowMin()) {
  return slotStatus(rawSlot(slotId), at) !== "open";
}
