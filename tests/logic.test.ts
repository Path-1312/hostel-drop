import { test } from "node:test";
import assert from "node:assert/strict";
import { dropDeliveryFee, ordersToFree, nextFeeStep, aloneDeliveryFee } from "../lib/logic/fees";
import { expectedOrders } from "../lib/logic/forecast";
import {
  pooledCostPerOrder,
  savingPerOrder,
  campusModel,
  tripsSaved,
  slotOps,
} from "../lib/logic/ops";

test("fee meter matches deck: Rs 30 -> 15 -> 0", () => {
  assert.equal(dropDeliveryFee(0), 30);
  assert.equal(dropDeliveryFee(4), 30);
  assert.equal(dropDeliveryFee(5), 15);
  assert.equal(dropDeliveryFee(9), 15); // S2 mock: 9/15, Rs 15
  assert.equal(dropDeliveryFee(14), 15);
  assert.equal(dropDeliveryFee(15), 0); // video: 14 -> 15, delivery drops to 0
  assert.equal(dropDeliveryFee(16), 0); // slide 3: meter hits 16, delivery 0
  assert.equal(ordersToFree(9), 6); // "6 more = FREE"
  assert.equal(ordersToFree(20), 0);
  assert.deepEqual(nextFeeStep(2), { fee: 15, ordersNeeded: 3 });
  assert.equal(nextFeeStep(15), null);
});

test("alone fee uses the real cart, else labelled estimate", () => {
  assert.deepEqual(aloneDeliveryFee(42), { amount: 42, label: "Rs 42", estimated: false });
  assert.equal(aloneDeliveryFee(undefined).estimated, true);
  assert.equal(aloneDeliveryFee(0).estimated, true);
});

test("forecast reproduces brief example (~26 orders, open extra slot)", () => {
  const f = expectedOrders({ residents: 500, meal: "dinner", avgRating: 2.1, menuFactor: 1.3 });
  assert.ok(Math.abs(f.expected - 25.6425) < 1e-6);
  assert.equal(f.rounded, 26);
  assert.equal(f.openExtraSlot, true);
  assert.equal(f.preAlertKitchens, true);
});

test("cost per order matches slide 4: Rs 58 -> Rs 28, ~Rs 30 saved", () => {
  assert.equal(pooledCostPerOrder(4), 27.75);
  assert.equal(Math.round(pooledCostPerOrder(4)), 28);
  assert.equal(Math.round(savingPerOrder(4)), 30);
  assert.equal(tripsSaved(100, 4), 75);
});

test("campus model matches slide 4 headline numbers", () => {
  const m = campusModel();
  assert.equal(m.pooledOrders, 3900);
  assert.equal(m.newOrders, 780);
  assert.equal(Math.round(m.monthlyContribution / 1000), 83); // Rs 83k
  assert.equal(Math.round(m.yearly.contribution / 1e7), 50); // Rs 50 Cr
  assert.equal(Math.round(m.yearly.newGov / 1e7), 103); // Rs 103 Cr
  assert.equal(Math.round(m.yearly.pooledOrders / 1e6), 23); // 23 Mn
  assert.ok(Math.abs(m.riderHoursFreedPerMonth - 1200) < 50); // ~1,200 rider-hours
});

test("slot ops for S7", () => {
  const s = slotOps({ slotId: "b-2045", forecast: 26, actual: 16, capacity: 15, ordersPerTrip: 4 });
  assert.equal(s.riderTrips, 4);
  assert.equal(s.tripsSaved, 12);
  assert.equal(s.passedToStudents, 240);
});

test("menu items: inStock is a number in search_menu (0 = sold out)", async () => {
  const { toMenuItem } = await import("../lib/swiggy/normalize");
  const base = { menu_item_id: "m", restaurant_id: "r", name: "x", price: 100 };
  assert.equal(toMenuItem({ ...base, inStock: 1 })!.inStock, true);
  assert.equal(toMenuItem({ ...base, inStock: 0 })!.inStock, false);
  assert.equal(toMenuItem({ ...base })!.inStock, true);
  assert.equal(toMenuItem({ ...base, in_stock: false })!.inStock, false);
});
