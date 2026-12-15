import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setTime, resetClock } from "../lib/demo/clock";
import { resetStore, joinSlot, rateMess, getOrder } from "../lib/store";
import { buildRuns, runsSummary, verifyOtp, simulateOthers, runEarnings } from "../lib/runs";
import { opsView } from "../lib/opsDashboard";
import type { CartView } from "../lib/swiggy/normalize";

const cart: CartView = {
  cartId: "c1", restaurantId: "r3", restaurantName: "Test Kitchen C",
  items: [{ menuItemId: "m2", name: "Chilli Paneer", quantity: 1, total: 149, isVeg: true }],
  itemCount: 1, itemTotal: 149, deliveryCharge: 38, taxes: 0, toPay: 167, couponCode: "FEAST", couponDiscount: 20, simulated: false,
};
const T = (h: number, m: number) => h * 60 + m;

beforeEach(() => {
  resetClock();
  resetStore();
});

function videoEvening() {
  rateMess("B", 2);
  setTime(T(19, 50));
  return joinSlot("dinner-2045", cart);
}

test("runs are planned at cut-off, not before", () => {
  videoEvening();
  assert.deepEqual(buildRuns("dinner-2045"), []);
  setTime(T(20, 0));
  assert.equal(buildRuns("dinner-2045").length, 4);
});

test("8:45 drop: 16 orders -> 4 runs of 4; 12 rider trips saved", () => {
  videoEvening();
  setTime(T(20, 21));
  const runs = buildRuns("dinner-2045");
  assert.deepEqual(runs.map((r) => r.orders.length), [4, 4, 4, 4]);
  const s = runsSummary("dinner-2045");
  assert.equal(s.orders, 16);
  assert.equal(s.tripsSaved, 12);
  assert.equal(s.pickedUp, 4);
  // every order is in exactly one run
  const ids = runs.flatMap((r) => r.orders.map((o) => o.id));
  assert.equal(new Set(ids).size, 16);
});

test("video beat: your run = 4 kitchen pickups, then Hostel A, then Hostel B", () => {
  videoEvening();
  setTime(T(20, 21));
  const mine = buildRuns("dinner-2045").find((r) => r.hasMine)!;
  const kinds = mine.stops.map((s) => (s.kind === "pickup" ? "P" : s.name));
  assert.deepEqual(kinds, ["P", "P", "P", "P", "Hostel A", "Hostel B"]);
  assert.deepEqual(mine.stops.filter((s) => s.kind === "drop").map((s) => s.atLabel), ["8:43 PM", "8:46 PM"]);
  assert.ok(mine.stops.filter((s) => s.kind === "pickup").every((s) => s.done));
});

test("OTP: only at the right stop, only once arrived, then the student sees it handed over", () => {
  const me = videoEvening();
  setTime(T(20, 30));
  const run = buildRuns("dinner-2045").find((r) => r.hasMine)!;
  assert.match((verifyOtp(run.id, "B", me.otp) as any).reason, /Not at Hostel B yet/);
  setTime(T(20, 46));
  assert.equal(verifyOtp(run.id, "B", "0000").ok, false);
  assert.equal(verifyOtp(run.id, "A", me.otp).ok, false, "your order isn't dropped at Hostel A");
  const ok = verifyOtp(run.id, "B", me.otp);
  assert.ok(ok.ok && ok.mine && ok.userName === "You");
  const again = verifyOtp(run.id, "B", me.otp);
  assert.ok(again.ok && again.alreadyHandedOver);
  // other students at the stop: simulated, and the stop completes
  const r = simulateOthers(run.id, "B");
  assert.equal(r.handedOver, 1);
  assert.ok(buildRuns("dinner-2045").find((x) => x.id === run.id)!.stops.find((s) => s.name === "Hostel B")!.done);
  assert.ok(getOrder(me.id));
});

test("run earnings: Rs 87 trip + Rs 6 x 4 drops = Rs 111; better per hour than 4 solo trips", () => {
  const e = runEarnings(4);
  assert.equal(e.total, 111);
  assert.equal(e.runMinutes, 37.5);
  assert.ok(e.perHour > e.solo.perHour);
  assert.equal(e.solo.total, 232);
});

test("S7 at 8:21: lunch + 8:45 batched; Rs 27.75 per order for the 8:45 drop", () => {
  videoEvening();
  setTime(T(20, 21));
  const v = opsView();
  const dinner = v.slots.find((s) => s.id === "dinner-2045")!;
  assert.equal(dinner.orders, 16);
  assert.equal(dinner.runs, 4);
  assert.equal(dinner.costPerOrder, 27.75);
  assert.equal(dinner.fee, 0);
  assert.equal(dinner.passedToStudents, 16 * 30);
  assert.equal(v.today.slotsBatched, 2);
  assert.equal(v.today.tripsSaved, 8 + 12);
  assert.equal(v.assumptions.pooledCostAt4, 27.75);
  // the 9:30 slot is visible (your 2-star rating) but still taking orders
  assert.equal(v.slots.find((s) => s.id === "dinner-2130")!.status, "open");
});

test("S7 forecast uses Mess Pulse x 40% (slide 4) and the scale card matches slide 4", () => {
  const v = opsView();
  const dinner = v.meals.find((m) => m.meal === "dinner")!;
  assert.ok(Math.abs(dinner.dropForecast - dinner.skipForecast * 0.4) < 1e-9);
  assert.equal(Math.round(v.scale.monthlyContribution / 1000), 83);
  assert.equal(Math.round(v.scale.yearly.contribution / 1e7), 50);
});

test("small slot: 5 orders -> one run of 5 (brief: 4-5 per rider)", () => {
  rateMess("B", 2);
  setTime(T(23, 59));
  const late = buildRuns("dinner-2130");
  assert.deepEqual(late.map((r) => r.orders.length), [5]);
});

test("your order keeps its join time in the slot's order list", async () => {
  const { slotOrders } = await import("../lib/store");
  videoEvening();
  const mine = slotOrders("dinner-2045").find((o) => o.mine)!;
  assert.equal(mine.joinAt, T(19, 50));
  const list = slotOrders("dinner-2045").map((o) => o.joinAt);
  assert.deepEqual(list, [...list].sort((a, b) => a - b));
});
