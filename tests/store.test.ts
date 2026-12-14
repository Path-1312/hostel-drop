import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setTime, resetClock, fmtTime, nowMin, setSpeed, advance } from "../lib/demo/clock";
import { resetStore, slotView, rateMess, messView, slotsFor, nextOpenSlot, joinSlot, JoinError, orderView, budgetView } from "../lib/store";
import { compare } from "../lib/checkout";
import type { CartView } from "../lib/swiggy/normalize";

const cart: CartView = {
  cartId: "c1", restaurantId: "r3", restaurantName: "Test Kitchen C",
  items: [{ menuItemId: "m2", name: "Chilli Paneer", quantity: 1, total: 149, isVeg: true }],
  itemCount: 1, itemTotal: 149, deliveryCharge: 38, taxes: 12, toPay: 179, couponCode: "FEAST", couponDiscount: 20, simulated: false,
};

beforeEach(() => {
  resetClock();
  resetStore();
});

test("demo clock: starts paused at 7:30 PM, plays and skips", async () => {
  assert.equal(fmtTime(nowMin()), "7:30 PM");
  advance(15);
  assert.equal(fmtTime(nowMin()), "7:45 PM");
  setSpeed(600); // 10 demo minutes per real second
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(nowMin() > 19 * 60 + 45 + 0.9);
  setSpeed(0);
  assert.equal(fmtTime(20 * 60 + 45), "8:45 PM");
  assert.equal(fmtTime(13 * 60 + 15), "1:15 PM");
});

test("S2 at 7:30: 8:45 drop 9/15, Rs 15, 6 more = free, closes 8:00", () => {
  const s = slotView("dinner-2045");
  assert.equal(s.ordersInSlot, 9);
  assert.equal(s.fee, 15);
  assert.equal(s.toFree, 6);
  assert.equal(s.cutoffLabel, "8:00 PM");
  assert.equal(s.minutesToCutoff, 30);
  assert.equal(s.status, "open");
  assert.equal(nextOpenSlot("B")!.id, "dinner-2045");
  assert.deepEqual(slotsFor("B").map((x) => x.label), ["1:15 PM", "8:45 PM", "11:30 PM"]);
});

test("Mess Pulse: a 2-star rating drops the average and the forecast opens the 9:30 drop", () => {
  const before = messView("B");
  assert.equal(before.avgRating, 2.5);
  assert.ok(before.forecast.expected <= 25);
  assert.equal(before.forecast.openExtraSlot, false);
  const after = rateMess("B", 2);
  assert.equal(after.avgRating, 2.4);
  assert.equal(after.ratingCount, 5);
  assert.ok(after.forecast.expected > 25);
  assert.ok(slotsFor("B").some((s) => s.label === "9:30 PM"));
  // changing your mind to 4 stars closes it again
  rateMess("B", 4);
  assert.equal(slotsFor("B").some((s) => s.label === "9:30 PM"), false);
});

test("video beat: 14/15 at 7:50, you join -> 15 -> delivery free; 16 by cut-off", () => {
  setTime(19 * 60 + 50);
  assert.equal(slotView("dinner-2045").ordersInSlot, 14);
  assert.equal(slotView("dinner-2045").feeIfYouJoin, 0);
  const o = joinSlot("dinner-2045", cart);
  assert.equal(o.feeAtJoin, 0);
  assert.equal(slotView("dinner-2045").ordersInSlot, 15);
  assert.equal(slotView("dinner-2045").fee, 0);
  setTime(20 * 60);
  assert.equal(slotView("dinner-2045").ordersInSlot, 16);
  // budget: 600 - 180 already spent - (149 + 12 - 20 + 0)
  assert.equal(budgetView().left, 600 - 180 - 141);
});

test("join rules: once per slot, not after cut-off", () => {
  joinSlot("dinner-2045", cart);
  assert.throws(() => joinSlot("dinner-2045", cart), JoinError);
  setTime(20 * 60 + 1);
  assert.throws(() => joinSlot("late-2330", { ...cart, items: [] }), JoinError);
  assert.throws(() => joinSlot("dinner-2130", cart), JoinError); // extra slot not open
});

test("early joiner pays Rs 15, gets it back when the drop fills", () => {
  const o = joinSlot("dinner-2045", cart); // 10th order at 7:30
  assert.equal(o.feeAtJoin, 15);
  setTime(20 * 60);
  const v = orderView(o.id)!;
  assert.equal(v.currentFee, 0);
  assert.equal(v.refund, 15);
  assert.equal(v.saving.vsAlone, 38);
});

test("S5 timeline follows the clock: 8:00 batched ... 8:46 Hostel B", () => {
  const o = joinSlot("dinner-2045", cart);
  setTime(20 * 60 + 3);
  assert.equal(orderView(o.id)!.slot.status, "batched");
  setTime(20 * 60 + 10);
  assert.equal(orderView(o.id)!.slot.status, "cooking");
  setTime(20 * 60 + 17);
  const mid = orderView(o.id)!.slot;
  assert.ok(mid.kitchensPickedUp > 0 && mid.kitchensPickedUp < mid.kitchens.length);
  setTime(20 * 60 + 20);
  const v = orderView(o.id)!.slot;
  assert.equal(v.status, "picked");
  assert.equal(v.kitchensPickedUp, v.kitchens.length);
  assert.deepEqual(v.timeline.map((t) => t.timeLabel), ["8:00 PM", "8:05 PM", "8:20 PM", "8:43 PM", "8:46 PM"]);
  setTime(20 * 60 + 46);
  assert.equal(orderView(o.id)!.slot.status, "arriving");
  assert.ok(orderView(o.id)!.slot.timeline.every((t) => t.done));
});

test("S4 comparison: alone uses Swiggy's real to_pay; drop swaps in the meter fee", () => {
  const c = compare(cart, 0);
  assert.equal(c.alone.total, 179);
  assert.equal(c.drop.total, 149 + 12 - 20 + 0);
  assert.equal(c.saving, 38);
  const est = compare({ ...cart, deliveryCharge: null, toPay: null }, 15);
  assert.equal(est.alone.estimated, true);
  assert.equal(est.alone.total, null);
  assert.equal(est.saving, 15);
  assert.equal(est.savingEstimated, true);
});
