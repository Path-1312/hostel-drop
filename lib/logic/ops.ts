/**
 * Ops dashboard maths - same assumptions as deck slide 4.
 * Unit test (tests/logic.test.ts) checks these reproduce the slide's numbers:
 *   Rs 58 -> Rs 28 per order, Rs 83k / campus / month, Rs 50 Cr, Rs 103 Cr GOV, 23 Mn orders.
 */

export const BASELINE_COST_PER_ORDER = 58; // Rs, midpoint of Elara's Rs 55-60
export const POOLED_TRIP_MULTIPLIER = 1.5; // one pooled trip costs 1.5x a solo trip
export const EXTRA_STOP_COST = 6; // Rs per order for the extra hostel stops
export const STUDENT_SHARE = 15; // Rs per order passed to students as lower delivery fee

export function pooledCostPerOrder(ordersPerTrip: number): number {
  return (BASELINE_COST_PER_ORDER * POOLED_TRIP_MULTIPLIER) / ordersPerTrip + EXTRA_STOP_COST;
}

export function savingPerOrder(ordersPerTrip: number): number {
  return BASELINE_COST_PER_ORDER - pooledCostPerOrder(ordersPerTrip);
}

/** Of the saving, Rs 15 goes to the student, the rest stays with Swiggy. */
export function swiggyMarginPerOrder(ordersPerTrip: number): number {
  return savingPerOrder(ordersPerTrip) - STUDENT_SHARE;
}

export function tripsSaved(pooledOrders: number, ordersPerTrip: number): number {
  return pooledOrders - pooledOrders / ordersPerTrip;
}

// ---------- slide 4 campus model ----------

export const CAMPUS_ASSUMPTIONS = {
  residents: 2000,
  shareWhoOrder: 0.65,
  ordersPerMonth: 6,
  shareMovedToDrops: 0.4,
  frequencyLift: 0.25,
  contributionPerNewOrder: 30, // Rs
  aov: 220, // Rs
  ordersPerTrip: 4,
  campuses: 500,
  /**
   * Team assumption back-solved to the slide's "~1,200 rider-hours freed":
   * each avoided solo campus trip is ~25 minutes of riding.
   */
  minutesPerSoloTrip: 25,
};

export type CampusAssumptions = typeof CAMPUS_ASSUMPTIONS;

export function campusModel(a: CampusAssumptions = CAMPUS_ASSUMPTIONS) {
  const ordersToday = a.residents * a.shareWhoOrder * a.ordersPerMonth; // 7,800
  const moved = ordersToday * a.shareMovedToDrops; // 3,120
  const newOrders = moved * a.frequencyLift; // 780
  const pooledOrders = moved + newOrders; // 3,900
  const margin = swiggyMarginPerOrder(a.ordersPerTrip); // Rs 15.25
  const monthlyContribution = pooledOrders * margin + newOrders * a.contributionPerNewOrder;
  const saved = tripsSaved(pooledOrders, a.ordersPerTrip);
  return {
    ordersToday,
    pooledOrders,
    newOrders,
    swiggyMarginPerOrder: margin,
    monthlyContribution, // ~Rs 83k
    tripsSavedPerMonth: saved,
    riderHoursFreedPerMonth: (saved * a.minutesPerSoloTrip) / 60, // ~1,200
    yearly: {
      contribution: monthlyContribution * 12 * a.campuses, // ~Rs 50 Cr
      newGov: newOrders * a.aov * 12 * a.campuses, // ~Rs 103 Cr
      pooledOrders: pooledOrders * 12 * a.campuses, // ~23 Mn
    },
  };
}

// ---------- per-slot numbers for S7 ----------

export interface SlotStats {
  slotId: string;
  forecast: number;
  actual: number;
  capacity: number; // orders at which the slot is "full" (free delivery)
  ordersPerTrip: number;
}

export function slotOps(s: SlotStats) {
  const trips = Math.ceil(s.actual / s.ordersPerTrip);
  return {
    ...s,
    fillRate: s.capacity ? s.actual / s.capacity : 0,
    forecastError: s.forecast ? (s.actual - s.forecast) / s.forecast : 0,
    riderTrips: trips,
    tripsSaved: s.actual - trips,
    costPerOrderPooled: pooledCostPerOrder(s.ordersPerTrip),
    costPerOrderBaseline: BASELINE_COST_PER_ORDER,
    passedToStudents: s.actual * STUDENT_SHARE,
  };
}

export const formatInr = (n: number) =>
  `Rs ${Math.round(n).toLocaleString("en-IN")}`;
