/**
 * Hostel Drop's own backend state: SIMULATED FOR PILOT (brief section 5).
 * Swiggy has no tool for slots, batching, mess menus or rider runs, so they live here:
 * one campus, two hostels, tonight's slots, seeded classmates' orders that join over
 * the demo clock, and the student's own (dry-run) Drop orders.
 *
 * In memory (resets on server restart or "Reset demo"). Numbers are chosen so the
 * video script works: 9/15 at 7:30, 14/15 just before you join, 16 at cut-off, and
 * your 2-star rating pushes the Mess Pulse forecast over 25 (extra 9:30 slot).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";
import { nowMin, fmtTime, hm } from "./demo/clock";
import { dropDeliveryFee, ordersToFree } from "./logic/fees";
import { averageRating, expectedOrders, type Meal } from "./logic/forecast";
import type { CartView } from "./swiggy/normalize";

// ---------- types (brief section 6 data model) ----------

export interface Hostel {
  id: string;
  campusId: string;
  name: string;
  residents: number;
  dropPoint: string;
}

export interface MessMeal {
  hostelId: string;
  meal: Meal;
  items: string[];
  /** 0.8-1.4: how skippable the menu is (seeded; brief says an LLM scores it) */
  menuFactor: number;
  ratings: { userId: string; stars: number }[];
}

export interface Slot {
  id: string;
  hostelIds: string[];
  meal: Meal;
  time: number; // demo minutes
  cutoff: number;
  /** extra slots appear only when the hostel forecast says so */
  extra?: { hostelId: string; above: number };
  maxEtaMinutes: number;
}

export interface SeedOrder {
  id: string;
  slotId: string;
  userName: string;
  hostelId: string;
  restaurant: string;
  items: string[];
  itemTotal: number;
  bagCount: number;
  joinAt: number;
  otp: string;
}

export interface DropOrder {
  id: string;
  slotId: string;
  userId: string;
  userName: string;
  hostelId: string;
  restaurant: string;
  restaurantId: string | null;
  items: { name: string; quantity: number; total: number | null }[];
  itemTotal: number;
  taxes: number;
  couponCode: string | null;
  couponDiscount: number;
  /** Swiggy's own delivery charge for this cart (what ordering alone costs); null = unknown */
  aloneDeliveryFee: number | null;
  feeAtJoin: number;
  otp: string;
  joinedAt: number;
  bagCount: number;
  mcp: { cartSnapshot: CartView; dryRun: true };
  rating?: { food?: number; drop?: number; rider?: number };
}

export interface Profile {
  id: string;
  name: string;
  hostelId: string;
  /** Swiggy Student Rewards check done + hostel chosen (S1). Simulated for pilot. */
  verified: boolean;
  email: string;
  weeklyBudget: number;
  spentThisWeek: number;
  diet: "any" | "veg";
}

// ---------- seed ----------

const ME = "me";

// The two pilot hostels in tonight's runs (ids stay A/B: the rider drops at A, then B).
const HOSTELS: Hostel[] = [
  { id: "A", campusId: "iitgn", name: "Aibaan", residents: 480, dropPoint: "Aibaan main entrance" },
  // 540 residents: with the seeded ratings, your 2-star rating moves the forecast from ~25 to ~26
  { id: "B", campusId: "iitgn", name: "Beauki", residents: 540, dropPoint: "Beauki main entrance" },
];

/** All IIT Gandhinagar hostels, for the S1 picker. Only the pilot hostels have Drops. */
export const IITGN_HOSTELS = [
  "Aibaan", "Beauki", "Chimair", "Duven", "Emiet", "Firpeal",
  "Griwiksh", "Hiqom", "Ijokha", "Jurqia", "Kyzeel", "Lekhaag",
];

const MESS: MessMeal[] = [
  {
    hostelId: "B",
    meal: "dinner",
    items: ["Lauki sabzi", "Dal", "Jeera rice", "Roti"],
    menuFactor: 1.3,
    ratings: [3, 2, 3, 2].map((stars, i) => ({ userId: `b${i}`, stars })),
  },
  {
    hostelId: "A",
    meal: "dinner",
    items: ["Rajma", "Rice", "Roti", "Salad"],
    menuFactor: 1.0,
    ratings: [3, 4, 3, 3, 4].map((stars, i) => ({ userId: `a${i}`, stars })),
  },
  // lunch (already served by 7:30 PM): feeds the 1:15 slot's forecast on S7
  {
    hostelId: "B",
    meal: "lunch",
    items: ["Chole", "Rice", "Roti", "Raita"],
    menuFactor: 1.0,
    ratings: [3, 3, 4, 3, 2, 3].map((stars, i) => ({ userId: `bl${i}`, stars })),
  },
  {
    hostelId: "A",
    meal: "lunch",
    items: ["Mix veg", "Dal", "Rice", "Roti"],
    menuFactor: 1.1,
    ratings: [3, 3, 4, 3].map((stars, i) => ({ userId: `al${i}`, stars })),
  },
];

const SLOTS: Slot[] = [
  { id: "lunch-1315", hostelIds: ["A", "B"], meal: "lunch", time: hm("13:15"), cutoff: hm("12:30"), maxEtaMinutes: 45 },
  { id: "dinner-2045", hostelIds: ["A", "B"], meal: "dinner", time: hm("20:45"), cutoff: hm("20:00"), maxEtaMinutes: 45 },
  {
    id: "dinner-2130",
    hostelIds: ["A", "B"],
    meal: "dinner",
    time: hm("21:30"),
    cutoff: hm("20:45"),
    maxEtaMinutes: 45,
    extra: { hostelId: "B", above: 25 },
  },
  { id: "late-2330", hostelIds: ["A", "B"], meal: "late_night", time: hm("23:30"), cutoff: hm("22:45"), maxEtaMinutes: 45 },
];

export const DEFAULT_SLOT_ID = "dinner-2045";

const NAMES = [
  "Aarav", "Diya", "Kabir", "Isha", "Rohan", "Meera", "Arjun", "Sana", "Vihaan", "Anaya",
  "Dev", "Tara", "Ishaan", "Nisha", "Yash", "Riya", "Om", "Kavya", "Neel", "Pooja",
];
const DISHES = [
  ["Veg thali", 189], ["Chicken biryani", 229], ["Paneer roll", 129], ["Masala dosa", 99],
  ["Rajma chawal bowl", 149], ["Chilli paneer + rice", 179], ["Dal khichdi", 119], ["Egg fried rice", 139],
] as const;

/** The slot's restaurant cluster: real nearby kitchens from the recorded audit, else placeholders. */
export function clusterRestaurants(): string[] {
  const fromEnv = (process.env.HOSTEL_DROP_CLUSTER ?? "").split("|").filter(Boolean); // set by npm run sim
  if (fromEnv.length >= 2) return fromEnv.slice(0, 4);
  try {
    const a = JSON.parse(fs.readFileSync(path.join(config.fixturesDir, "audit-summary.json"), "utf8"));
    const names: string[] = (a.slotCluster ?? []).map((r: { name: string }) => r.name).filter(Boolean);
    if (names.length >= 2) return names.slice(0, 4);
  } catch {
    /* not recorded yet */
  }
  return ["City kitchen 1", "City kitchen 2", "City kitchen 3"];
}

function seedOrders(): SeedOrder[] {
  // classmates order from the 3 closest cluster kitchens; your pick is usually the 4th pickup
  const kitchens = clusterRestaurants().slice(0, 3);
  // [slotId, joinAt times]. Dinner: 9 in by 7:30, 14 by 7:50, one more at 7:56 (16 with you).
  const plan: [string, number[]][] = [
    ["lunch-1315", [700, 705, 711, 716, 720, 724, 729, 733, 737, 741, 746]],
    ["dinner-2045", [1128, 1134, 1140, 1146, 1152, 1158, 1162, 1166, 1170, 1176, 1180, 1184, 1187, 1190, 1196]],
    ["dinner-2130", [1185, 1199, 1208, 1215, 1222]],
    ["late-2330", [1215, 1240, 1262, 1290, 1305, 1320, 1338, 1350]],
  ];
  const out: SeedOrder[] = [];
  let n = 0;
  for (const [slotId, times] of plan) {
    times.forEach((joinAt, i) => {
      const [dish, price] = DISHES[(n * 3 + i) % DISHES.length];
      const qty = n % 5 === 0 ? 2 : 1;
      out.push({
        id: `seed-${slotId}-${i}`,
        slotId,
        userName: NAMES[n % NAMES.length],
        hostelId: n % 2 === 0 ? "B" : "A",
        restaurant: kitchens[n % kitchens.length],
        items: [qty === 2 ? `2 x ${dish}` : dish],
        itemTotal: price * qty,
        bagCount: qty,
        joinAt,
        // fixed per order so the demo is repeatable; only the rider app checks it
        otp: String(1000 + ((n * 7919 + i * 104729) % 9000)),
      });
      n++;
    });
  }
  return out;
}

export interface Push {
  id: number;
  title: string;
  body: string;
  href: string;
  /** wall-clock ms: the phone shows it from then on */
  showAt: number;
}

interface State {
  /** changes on every reset, so the phone forgets which notifications it has shown */
  epoch: string;
  pushes: Push[];
  pushed: Record<string, true>;
  hostels: Hostel[];
  mess: MessMeal[];
  slots: Slot[];
  seeded: SeedOrder[];
  orders: DropOrder[];
  profile: Profile;
  /** orderId -> when the rider handed it over (OTP checked, or simulated for classmates) */
  handovers: Record<string, { at: number; by: "otp" | "simulated" }>;
}

const g = globalThis as unknown as { __hdStore?: State };

function fresh(): State {
  return {
    epoch: crypto.randomBytes(4).toString("hex"),
    pushes: [],
    pushed: {},
    hostels: HOSTELS.map((h) => ({ ...h })),
    mess: MESS.map((m) => ({ ...m, ratings: m.ratings.map((r) => ({ ...r })) })),
    slots: SLOTS.map((s) => ({ ...s })),
    seeded: seedOrders(),
    orders: [],
    handovers: {},
    profile: {
      id: ME,
      name: "Kunal",
      hostelId: "B",
      verified: false,
      email: "kunal.s@iitgn.ac.in",
      weeklyBudget: 600,
      spentThisWeek: 180,
      diet: "any",
    },
  };
}
const S = () => (g.__hdStore ??= fresh());

export function resetStore() {
  g.__hdStore = fresh();
}

export const epoch = () => S().epoch;

// ---------- S1 verification (simulated: Swiggy MCP has no Student Rewards tool) ----------

export function verifyStudent(hostelId: string) {
  const h = S().hostels.find((x) => x.id === hostelId);
  if (!h) throw new Error("Hostel Drop isn't live in that hostel yet.");
  const p = S().profile;
  p.verified = true;
  p.hostelId = h.id;
  return p;
}

// ---------- phone notifications (push banners inside the phone frame) ----------

/** Queue a notification. `key` makes it fire once per demo run. */
export function notify(n: Omit<Push, "id" | "showAt">, opts: { key?: string; delayMs?: number } = {}) {
  const st = S();
  if (opts.key) {
    if (st.pushed[opts.key]) return null;
    st.pushed[opts.key] = true;
  }
  const push: Push = { ...n, id: st.pushes.length + 1, showAt: Date.now() + (opts.delayMs ?? 0) };
  st.pushes.push(push);
  return push;
}

export function latestPush(): Push | null {
  const due = S().pushes.filter((p) => p.showAt <= Date.now());
  return due.at(-1) ?? null;
}

// ---------- mess pulse ----------

export function hostel(id: string) {
  return S().hostels.find((h) => h.id === id)!;
}
export const profile = () => S().profile;

export function messView(hostelId: string, meal: Meal = "dinner") {
  // no mess at late night: students compare against tonight's dinner
  const m = S().mess.find((x) => x.hostelId === hostelId && x.meal === (meal === "late_night" ? "dinner" : meal))!;
  const h = hostel(hostelId);
  const avg = averageRating(m.ratings.map((r) => r.stars)) ?? 3;
  const forecast = expectedOrders({
    residents: h.residents,
    meal,
    avgRating: avg,
    menuFactor: meal === "late_night" ? 1.0 : m.menuFactor,
  });
  return {
    hostelId,
    hostelName: h.name,
    meal,
    items: m.items,
    menuFactor: m.menuFactor,
    avgRating: Math.round(avg * 10) / 10,
    ratingCount: m.ratings.length,
    myRating: m.ratings.find((r) => r.userId === ME)?.stars ?? null,
    forecast,
    simulated: true as const,
  };
}

export function rateMess(hostelId: string, stars: number, meal: Meal = "dinner") {
  const m = S().mess.find((x) => x.hostelId === hostelId && x.meal === meal);
  if (!m) throw new Error("No mess menu for that hostel");
  const s = Math.max(1, Math.min(5, Math.round(stars)));
  const mine = m.ratings.find((r) => r.userId === ME);
  if (mine) mine.stars = s;
  else m.ratings.push({ userId: ME, stars: s });
  return messView(hostelId, meal);
}

// ---------- slots ----------

export type SlotStatus = "open" | "batched" | "cooking" | "picked" | "arriving" | "done";

function slotVisible(s: Slot): boolean {
  if (!s.extra) return true;
  return messView(s.extra.hostelId, s.meal).forecast.expected > s.extra.above;
}

function ordersIn(slotId: string, at: number) {
  const slot = S().slots.find((s) => s.id === slotId)!;
  const seeded = S().seeded.filter((o) => o.slotId === slotId && o.joinAt <= Math.min(at, slot.cutoff));
  const mine = S().orders.filter((o) => o.slotId === slotId);
  return { seeded, mine, count: seeded.length + mine.length };
}

/** Timeline stage times for a slot (brief S5 mock: 8:00 / 8:05 / 8:20 / 8:43 / 8:46). */
export function slotTimeline(s: Slot) {
  return [
    { key: "batched", label: "Batched", at: s.cutoff },
    { key: "cooking", label: "Cooking", at: s.cutoff + 5 },
    { key: "picked", label: "Picked up", at: s.time - 25 },
    { key: "hostelA", label: hostel("A").name, at: s.time - 2 },
    { key: "hostelB", label: hostel("B").name, at: s.time + 1 },
  ];
}

/** Kitchen pickups happen between cooking and "picked up". */
export function pickupTimes(s: Slot, kitchens: number) {
  const start = s.cutoff + 12;
  const end = s.time - 25;
  return Array.from({ length: kitchens }, (_, i) =>
    kitchens === 1 ? end : start + ((end - start) * i) / (kitchens - 1),
  );
}

export function slotStatus(s: Slot, at: number): SlotStatus {
  if (at < s.cutoff) return "open";
  if (at < s.cutoff + 5) return "batched";
  if (at < s.time - 25) return "cooking";
  if (at < s.time - 2) return "picked";
  if (at < s.time + 5) return "arriving";
  return "done";
}

export function slotView(slotId: string, at: number = nowMin()) {
  const s = S().slots.find((x) => x.id === slotId);
  if (!s) throw new Error(`Unknown slot ${slotId}`);
  const { seeded, mine, count } = ordersIn(slotId, at);
  const status = slotStatus(s, at);
  const kitchens = [...new Set([...seeded.map((o) => o.restaurant), ...mine.map((o) => o.restaurant)])];
  const pickups = pickupTimes(s, kitchens.length);
  return {
    id: s.id,
    meal: s.meal,
    label: fmtTime(s.time),
    time: s.time,
    cutoff: s.cutoff,
    cutoffLabel: fmtTime(s.cutoff),
    hostelIds: s.hostelIds,
    hostelNames: s.hostelIds.map((h) => hostel(h).name),
    visible: slotVisible(s),
    extra: !!s.extra,
    status,
    minutesToCutoff: Math.max(0, Math.ceil(s.cutoff - at)),
    ordersInSlot: count,
    fee: dropDeliveryFee(count),
    toFree: ordersToFree(count),
    /** fee if one more order joins (what the student pays by joining now) */
    feeIfYouJoin: dropDeliveryFee(count + 1),
    maxEtaMinutes: s.maxEtaMinutes,
    kitchens,
    kitchensPickedUp: status === "open" ? 0 : pickups.filter((t) => t <= at).length,
    timeline: slotTimeline(s).map((t) => ({ ...t, timeLabel: fmtTime(t.at), done: at >= t.at })),
    myOrderIds: mine.map((o) => o.id),
    simulated: true as const,
  };
}
export type SlotView = ReturnType<typeof slotView>;

export function slotsFor(hostelId: string, at: number = nowMin()) {
  return S()
    .slots.filter((s) => s.hostelIds.includes(hostelId))
    .map((s) => slotView(s.id, at))
    .filter((v) => v.visible)
    .sort((a, b) => a.time - b.time);
}

/** The next slot still taking orders for this hostel. */
export function nextOpenSlot(hostelId: string, at: number = nowMin()) {
  return slotsFor(hostelId, at).find((s) => s.status === "open") ?? null;
}

export function seededOrders(slotId: string, at: number = nowMin()) {
  return ordersIn(slotId, at).seeded;
}

// ---------- joining ----------

export class JoinError extends Error {}

export function joinSlot(slotId: string, cart: CartView, at: number = nowMin()): DropOrder {
  const s = S().slots.find((x) => x.id === slotId);
  if (!s || !slotVisible(s)) throw new JoinError("That drop isn't open.");
  if (at >= s.cutoff) throw new JoinError(`The ${fmtTime(s.time)} drop closed at ${fmtTime(s.cutoff)}.`);
  if (!cart.items.length || cart.itemTotal == null) throw new JoinError("Your Swiggy cart is empty.");
  if (S().orders.some((o) => o.slotId === slotId && o.userId === ME)) {
    throw new JoinError("You're already in this drop.");
  }
  const before = ordersIn(slotId, at).count;
  const fee = dropDeliveryFee(before + 1);
  const p = S().profile;
  const order: DropOrder = {
    id: `D${String(S().orders.length + 1).padStart(3, "0")}-${crypto.randomBytes(2).toString("hex")}`,
    slotId,
    userId: ME,
    userName: p.name,
    hostelId: p.hostelId,
    restaurant: cart.restaurantName ?? "Restaurant",
    restaurantId: cart.restaurantId,
    items: cart.items.map((i) => ({ name: i.name, quantity: i.quantity, total: i.total })),
    itemTotal: cart.itemTotal,
    taxes: cart.taxes ?? 0,
    couponCode: cart.couponCode,
    couponDiscount: cart.couponDiscount,
    aloneDeliveryFee: cart.deliveryCharge,
    feeAtJoin: fee,
    otp: String(crypto.randomInt(1000, 10000)),
    joinedAt: at,
    bagCount: Math.max(1, cart.items.reduce((a, i) => a + i.quantity, 0)),
    mcp: { cartSnapshot: cart, dryRun: true },
  };
  S().orders.push(order);
  p.spentThisWeek += dropTotal(order, fee);
  return order;
}

/** What the student pays in the drop at a given drop fee. */
export function dropTotal(o: Pick<DropOrder, "itemTotal" | "taxes" | "couponDiscount">, fee: number) {
  return Math.max(0, o.itemTotal + o.taxes - o.couponDiscount + fee);
}

export function getOrder(id: string) {
  return S().orders.find((o) => o.id === id) ?? null;
}
export function myOrders() {
  return S().orders.filter((o) => o.userId === ME);
}

export function orderView(id: string, at: number = nowMin()) {
  const o = getOrder(id);
  if (!o) return null;
  const slot = slotView(o.slotId, at);
  // fee falls for everyone as the drop fills; the final fee is set at cut-off
  const currentFee = slot.fee;
  const aloneFee = o.aloneDeliveryFee;
  return {
    order: o,
    slot,
    currentFee,
    refund: Math.max(0, o.feeAtJoin - currentFee),
    total: dropTotal(o, currentFee),
    saving: {
      vsAlone: aloneFee != null ? Math.max(0, aloneFee - currentFee) : Math.max(0, 30 - currentFee),
      aloneFeeEstimated: aloneFee == null,
    },
  };
}

export function rateOrder(id: string, rating: { food?: number; drop?: number; rider?: number }) {
  const o = getOrder(id);
  if (!o) throw new Error("Unknown order");
  o.rating = { ...o.rating, ...rating };
  return o.rating;
}

export function budgetView() {
  const p = S().profile;
  return { weekly: p.weeklyBudget, spent: p.spentThisWeek, left: Math.max(0, p.weeklyBudget - p.spentThisWeek), diet: p.diet };
}

// ---------- everyone's orders in a slot (for rider runs and ops) ----------

export interface SlotOrder {
  id: string;
  userName: string;
  hostelId: string;
  restaurant: string;
  items: string[];
  itemTotal: number;
  bags: number;
  joinAt: number;
  otp: string;
  mine: boolean;
}

/** Orders that made it into the slot by `at` (capped at cut-off), oldest first. */
export function slotOrders(slotId: string, at: number = nowMin()): SlotOrder[] {
  const { seeded, mine } = ordersIn(slotId, at);
  const all: SlotOrder[] = [
    ...seeded.map((o) => ({
      id: o.id,
      userName: o.userName,
      hostelId: o.hostelId,
      restaurant: o.restaurant,
      items: o.items,
      itemTotal: o.itemTotal,
      bags: o.bagCount,
      joinAt: o.joinAt,
      otp: o.otp,
      mine: false,
    })),
    ...mine.map((o) => ({
      id: o.id,
      userName: o.userName,
      hostelId: o.hostelId,
      restaurant: o.restaurant,
      items: o.items.map((i) => (i.quantity > 1 ? `${i.quantity} x ${i.name}` : i.name)),
      itemTotal: o.itemTotal,
      bags: o.bagCount,
      joinAt: o.joinedAt,
      otp: o.otp,
      mine: true,
    })),
  ];
  return all.sort((a, b) => a.joinAt - b.joinAt || a.id.localeCompare(b.id));
}

export function rawSlot(slotId: string) {
  const s = S().slots.find((x) => x.id === slotId);
  if (!s) throw new Error(`Unknown slot ${slotId}`);
  return s;
}

export function allSlots() {
  return S().slots;
}

export function hostels() {
  return S().hostels;
}

export function handover(orderId: string) {
  return S().handovers[orderId] ?? null;
}

export function markHandedOver(orderId: string, at: number, by: "otp" | "simulated") {
  S().handovers[orderId] ??= { at, by };
  return S().handovers[orderId];
}
