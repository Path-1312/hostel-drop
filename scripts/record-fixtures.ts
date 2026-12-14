/**
 * Records real Swiggy Food MCP responses into fixtures/ for DEMO_MODE.
 * Read-only calls only: nothing is added to the cart and no order is placed.
 *
 *   1. npm run dev, open http://localhost:3000/dev, Connect Swiggy (phone + OTP)
 *   2. npm run record                      (uses the account's default address)
 *      npm run record -- --address <id>    (pick the hostel address explicitly)
 */
import fs from "node:fs";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  if (fs.existsSync(f)) process.loadEnvFile(f);
}
process.env.DEMO_MODE = "0";
process.env.RECORD_FIXTURES = "1";
process.env.ALLOW_REAL_ORDER = "0";


// Restaurant searches (cuisines / meal types for the Drop Menu)
const RESTAURANT_QUERIES = ["thali", "biryani", "north indian", "south indian", "healthy", "rolls"];
// Dish searches used by the three tested Drop Buddy prompts and the S2 suggestions
// Covers the S2 picks, the 3 filmed prompts and the offline planner's retry words.
const DISH_QUERIES = [
  "paneer roll",
  "chicken biryani",
  "masala dosa",
  "chilli paneer",
  "schezwan",
  "khichdi",
  "dal rice",
  "biryani",
  "veg thali",
  "salad",
  "bowl",
];
const VEG_QUERIES = ["khichdi", "dal rice"]; // "something light and veg"
const SLOT_MAX_MIN = 45;
const AUDIT_MAX_MIN = 40; // slide 1: "restaurants with real meals deliver to us in <=40 min"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const argAddress = (() => {
  const i = process.argv.indexOf("--address");
  return i > -1 ? process.argv[i + 1] : process.env.HOSTEL_ADDRESS_ID;
})();

function log(ok: boolean, label: string, extra = "") {
  console.log(`${ok ? "  ok " : "  ERR"} ${label}${extra ? `  ${extra}` : ""}`);
}

async function main() {
  const { listTools, callTool } = await import("../lib/swiggy/mcp");
  const { searchSlotDishes } = await import("../lib/agent/dishes");
  const { config } = await import("../lib/config");
  console.log(`Recording from ${config.mcpBase}/food into ${config.fixturesDir}\n`);

  const tools = await listTools("food");
  log(tools.length > 0, "tools/list", `${tools.length} tools`);

  const addr = await callTool("get_addresses", {});
  log(addr.ok, "get_addresses", addr.error ?? `${addr.data?.addresses?.length ?? 0} saved`);
  const addresses: { id: string; addressLine: string; addressTag?: string }[] =
    addr.data?.addresses ?? [];
  const addressId =
    argAddress || addr.data?.resolution?.defaultAddressId || addresses[0]?.id;
  if (!addressId) {
    console.error("\nNo saved address. Add the hostel address in the Swiggy app and rerun.");
    process.exit(1);
  }
  const chosen = addresses.find((a) => a.id === addressId);
  console.log(`  using address ${addressId}${chosen ? ` (${chosen.addressTag ?? ""} ${chosen.addressLine.slice(0, 40)}...)` : ""}\n`);

  type R = { id?: string; name: string; cuisines?: string[]; deliveryTimeMinutes?: number; costForTwo?: string };
  const audit: Record<string, { total: number; within40: number; within45: number; names: string[] }> = {};
  const cluster = new Map<string, R>();

  for (const query of RESTAURANT_QUERIES) {
    const r = await callTool("search_restaurants", { query, addressId });
    const list: R[] = r.data?.restaurants ?? [];
    const w40 = list.filter((x) => (x.deliveryTimeMinutes ?? 999) <= AUDIT_MAX_MIN);
    const w45 = list.filter((x) => (x.deliveryTimeMinutes ?? 999) <= SLOT_MAX_MIN);
    audit[query] = {
      total: list.length,
      within40: w40.length,
      within45: w45.length,
      names: w45.map((x) => `${x.name} (${x.deliveryTimeMinutes} min)`),
    };
    w45.forEach((x) => x.id && cluster.set(x.id, x));
    log(r.ok, `search_restaurants "${query}"`, r.error ?? `${list.length} found, ${w45.length} make a 45-min slot`);
    await sleep(400);
  }

  // same search Drop Buddy runs: search_menu + search_restaurants ETA lookups (all recorded)
  const dishRuns = [
    ...DISH_QUERIES.map((query) => ({ query, vegOnly: false })),
    ...VEG_QUERIES.map((query) => ({ query, vegOnly: true })),
  ];
  for (const { query, vegOnly } of dishRuns) {
    const r = await searchSlotDishes({ addressId, query, vegOnly, maxEtaMinutes: SLOT_MAX_MIN });
    log(
      r.ok,
      `dishes "${query}"${vegOnly ? " (veg)" : ""}`,
      r.ok ? `${r.found} items, ${r.dishes.filter((d) => d.slotEligible).length} make the slot` : r.error,
    );
    await sleep(400);
  }

  // Slot cluster: closest restaurants that can make the slot (brief section 6)
  const top = [...cluster.values()]
    .sort((a, b) => (a.deliveryTimeMinutes ?? 99) - (b.deliveryTimeMinutes ?? 99))
    .slice(0, 5);
  for (const rest of top) {
    const m = await callTool("get_restaurant_menu", { restaurantId: rest.id, addressId });
    log(m.ok, `get_restaurant_menu ${rest.name}`, m.error ?? `${m.data?.categories?.length ?? 0} categories`);
    await sleep(400);
    const c = await callTool("fetch_food_coupons", { restaurantId: rest.id, addressId });
    log(c.ok, `fetch_food_coupons ${rest.name}`, c.error ?? `${c.data?.summary?.total_coupons ?? 0} coupons`);
    await sleep(400);
  }

  const cart = await callTool("get_food_cart", { addressId });
  log(cart.ok, "get_food_cart", cart.error ?? `${cart.data?.data?.item_count ?? 0} items in cart`);
  const pay = await callTool("get_payment_options", { addressId });
  log(pay.ok, "get_payment_options", pay.error ?? "recorded (shown only on S4)");

  const summary = {
    recordedAt: new Date().toISOString(),
    addressId,
    note:
      "From the Swiggy MCP search API at this time and address. Cross-check only: slide 1's app audit should still be done in the Swiggy app at 8-9 pm.",
    slotCluster: top.map((r) => ({ id: r.id, name: r.name, eta: r.deliveryTimeMinutes, cuisines: r.cuisines })),
    byQuery: audit,
  };
  fs.mkdirSync(config.fixturesDir, { recursive: true });
  fs.writeFileSync(path.join(config.fixturesDir, "audit-summary.json"), JSON.stringify(summary, null, 2));

  console.log(`\nSlot cluster (<= ${SLOT_MAX_MIN} min):`);
  top.forEach((r) => console.log(`  - ${r.name} · ${r.deliveryTimeMinutes} min`));
  console.log(`\nSaved fixtures/ and fixtures/audit-summary.json. Commit fixtures/ (never .data/).`);
}

main().catch((e) => {
  console.error("\nRecording stopped:", e instanceof Error ? e.message : e);
  if (/sign in|Not signed/i.test(String(e?.message))) {
    console.error("Open http://localhost:3000/dev and tap Connect Swiggy first.");
  }
  process.exit(1);
});
