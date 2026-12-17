/**
 * S7 Ops dashboard: computed from the seeded slots (brief section 6), same assumptions as
 * deck slide 4. Simulated for pilot.
 */
import { nowMin, fmtTime } from "./demo/clock";
import { allSlots, hostels, messView, slotView, slotOrders } from "./store";
import { buildRuns } from "./runs";
import { dropDeliveryFee, FREE_AT } from "./logic/fees";
import {
  BASELINE_COST_PER_ORDER,
  CAMPUS_ASSUMPTIONS,
  campusModel,
  pooledCostPerOrder,
} from "./logic/ops";
import type { Meal } from "./logic/forecast";

/** Slide 4: 40% of today's orders move to Drops. Applied to the Mess Pulse forecast. */
export const DROP_SHARE = CAMPUS_ASSUMPTIONS.shareMovedToDrops;
/** The fee meter starts at Rs 30: what a student pays per order without the drop discount. */
export const STANDARD_FEE = 30;

const MEAL_LABEL: Record<Meal, string> = { lunch: "Lunch", dinner: "Dinner", late_night: "Late night" };

export function opsView(at: number = nowMin()) {
  const slots = allSlots()
    .map((s) => slotView(s.id, at))
    .filter((s) => s.visible)
    .sort((a, b) => a.time - b.time);

  const slotRows = slots.map((s) => {
    const planned = s.status !== "open";
    const runs = buildRuns(s.id, at);
    const orders = slotOrders(s.id, at).length;
    const perRun = runs.length ? orders / runs.length : null;
    const pooledCost = perRun ? pooledCostPerOrder(perRun) : null;
    const finalFee = dropDeliveryFee(orders); // everyone pays the fee the drop ends on
    return {
      id: s.id,
      label: s.label,
      hostels: s.hostelNames,
      extra: s.extra,
      meal: s.meal,
      status: s.status,
      planned,
      cutoffLabel: s.cutoffLabel,
      orders,
      fillRate: orders / FREE_AT,
      runs: runs.length,
      ordersPerRun: perRun,
      tripsSaved: planned ? orders - runs.length : 0,
      costPerOrder: pooledCost,
      fee: finalFee,
      passedToStudents: orders * (STANDARD_FEE - finalFee),
      batchingSaving: pooledCost != null ? orders * (BASELINE_COST_PER_ORDER - pooledCost) : 0,
    };
  });

  // rider runs and kitchen tickets, once a slot's plan is made at cut-off
  const runList = slots.flatMap((s) =>
    buildRuns(s.id, at).map((r) => ({
      id: r.id,
      slotLabel: s.label,
      rider: r.riderName,
      orders: r.orders.length,
      bags: r.bags,
      pickups: r.stops.filter((x) => x.kind === "pickup").map((x) => ({ name: x.name, atLabel: x.atLabel, done: x.done })),
      drops: r.stops.filter((x) => x.kind === "drop").map((x) => ({ name: x.name, atLabel: x.atLabel, done: x.done })),
      riderEarns: r.earnings.total,
      state: (s.status === "done" ? "done" : r.stops.some((x) => x.kind === "pickup" && x.done) ? "out" : "waiting") as "done" | "out" | "waiting",
    })),
  ).reverse(); // newest Drop first
  const ticketMap = new Map<string, { kitchen: string; slotLabel: string; orders: number; bags: number; readyBy: number; readyByLabel: string; picked: boolean }>();
  for (const s of slots)
    for (const r of buildRuns(s.id, at))
      for (const st of r.stops)
        if (st.kind === "pickup") {
          const key = `${s.id}|${st.name}`;
          const t = ticketMap.get(key) ?? { kitchen: st.name, slotLabel: s.label, orders: 0, bags: 0, readyBy: st.at, readyByLabel: st.atLabel, picked: true };
          t.orders += st.orders.length;
          t.bags += st.bags;
          if (st.at < t.readyBy) Object.assign(t, { readyBy: st.at, readyByLabel: st.atLabel });
          t.picked = t.picked && st.done;
          ticketMap.set(key, t);
        }
  const kitchenTickets = [...ticketMap.values()].sort((a, b) => b.readyBy - a.readyBy || b.orders - a.orders); // newest first

  // forecast vs actual, per meal (Mess Pulse forecast x share that goes through a Drop)
  const meals = (["lunch", "dinner", "late_night"] as Meal[]).map((meal) => {
    const skip = hostels().reduce((a, h) => a + messView(h.id, meal).forecast.expected, 0);
    const rows = slotRows.filter((r) => r.meal === meal);
    const actual = rows.reduce((a, r) => a + r.orders, 0);
    const final = rows.every((r) => r.planned);
    return {
      meal,
      label: MEAL_LABEL[meal],
      slots: rows.map((r) => r.label),
      skipForecast: skip,
      dropForecast: skip * DROP_SHARE,
      actual,
      final,
    };
  });

  const done = slotRows.filter((r) => r.planned);
  const sum = (f: (r: (typeof done)[number]) => number) => done.reduce((a, r) => a + f(r), 0);
  const orders = sum((r) => r.orders);
  const runs = sum((r) => r.runs);
  const saving = sum((r) => r.batchingSaving);
  const passed = sum((r) => r.passedToStudents);
  const tripsSaved = sum((r) => r.tripsSaved);

  return {
    clock: fmtTime(at),
    assumptions: {
      baselineCost: BASELINE_COST_PER_ORDER,
      ordersPerTrip: CAMPUS_ASSUMPTIONS.ordersPerTrip,
      pooledCostAt4: pooledCostPerOrder(CAMPUS_ASSUMPTIONS.ordersPerTrip),
      dropShare: DROP_SHARE,
      standardFee: STANDARD_FEE,
      minutesPerSoloTrip: CAMPUS_ASSUMPTIONS.minutesPerSoloTrip,
    },
    today: {
      slotsBatched: done.length,
      orders,
      runs,
      tripsSaved,
      riderHoursSaved: (tripsSaved * CAMPUS_ASSUMPTIONS.minutesPerSoloTrip) / 60,
      avgCostPerOrder: orders ? BASELINE_COST_PER_ORDER - saving / orders : null,
      batchingSaving: saving,
      passedToStudents: passed,
      keptBySwiggy: saving - passed,
      fillRate: done.length ? done.reduce((a, r) => a + Math.min(1, r.fillRate), 0) / done.length : null,
    },
    hostels: hostels().map((h) => {
      const dinner = messView(h.id, "dinner");
      const lunch = messView(h.id, "lunch");
      return {
        id: h.id,
        name: h.name,
        residents: h.residents,
        dinnerRating: dinner.avgRating,
        dinnerRatings: dinner.ratingCount,
        lunchRating: lunch.avgRating,
        dinnerForecast: dinner.forecast.expected,
      };
    }),
    meals,
    slots: slotRows,
    runs: runList,
    kitchenTickets,
    scale: campusModel(),
    simulated: true as const,
  };
}
export type OpsView = ReturnType<typeof opsView>;
