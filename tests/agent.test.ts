import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startMockSwiggy } from "./mock-swiggy";
import { startMockLlm } from "./mock-llm";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hostel-drop-agent-"));
process.env.HOSTEL_DROP_DATA_DIR = path.join(tmp, "data");
process.env.HOSTEL_DROP_FIXTURES_DIR = path.join(tmp, "fixtures");
process.env.APP_URL = "http://localhost:3000";
process.env.RECORD_FIXTURES = "1";
process.env.DEMO_MODE = "0";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.HOSTEL_ADDRESS_ID;

let swiggy: Awaited<ReturnType<typeof startMockSwiggy>>;
let llm: Awaited<ReturnType<typeof startMockLlm>>;

before(async () => {
  swiggy = await startMockSwiggy();
  llm = await startMockLlm();
  process.env.SWIGGY_MCP_BASE = swiggy.url;
  const oauth = await import("../lib/swiggy/oauth");
  const { code, state } = await swiggy.authorize(await oauth.beginLogin());
  await oauth.finishLogin(code, state);
});
after(async () => {
  await swiggy.close();
  await llm.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function ask(sessionId: string, text: string) {
  const { runBuddy } = await import("../lib/agent/run");
  const events: any[] = [];
  await runBuddy(sessionId, text, (e) => events.push(e));
  return {
    events,
    texts: events.filter((e) => e.type === "text").map((e) => e.text),
    options: events.filter((e) => e.type === "options").flatMap((e) => e.options),
    cart: events.filter((e) => e.type === "cart").at(-1)?.cart,
    mcp: events.filter((e) => e.type === "trace").map((e) => e.entry),
    errors: events.filter((e) => e.type === "error"),
    provider: events.find((e) => e.type === "meta")?.provider,
  };
}

test("offline planner parses the three filmed prompts", async () => {
  const { parseRequest } = await import("../lib/llm/offline");
  assert.deepEqual(parseRequest("Something spicy under ₹150 for the 8:45 drop"), { query: "chilli paneer", maxPrice: 150, vegOnly: false, qty: 1 });
  assert.deepEqual(parseRequest("Light veg dinner under ₹120"), { query: "khichdi", maxPrice: 120, vegOnly: true, qty: 1 });
  assert.deepEqual(parseRequest("Chicken biryani, budget ₹250"), { query: "chicken biryani", maxPrice: 250, vegOnly: false, qty: 1 });
  assert.equal(parseRequest("non veg roll").vegOnly, false);
});

test("offline: search shows only slot-eligible, in-budget, in-stock, simple dishes", async () => {
  const r = await ask("off-1", "Something spicy under ₹150 for the 8:45 drop");
  assert.equal(r.provider, "offline");
  assert.deepEqual(r.errors, []);
  const names = r.options.map((o: any) => o.name).sort();
  // m3 is at a 52-min restaurant, m4 over budget, m5 needs a variant, m6 sold out
  assert.deepEqual(names, ["Test Chilli Paneer", "Test Roll"]);
  assert.ok(r.options.every((o: any) => o.slotEligible === true && o.etaMinutes <= 45));
  const tools = r.mcp.map((t: any) => t.tool);
  assert.ok(tools.includes("get_addresses"));
  assert.ok(tools.includes("search_menu"));
  assert.ok(tools.includes("search_restaurants"), "ETA check must be a visible MCP call");
});

test("offline: add -> real update_food_cart -> coupon only counted when discount > 0", async () => {
  const first = await ask("off-2", "Something spicy under ₹150");
  const paneer = first.options.find((o: any) => o.name === "Test Chilli Paneer");
  const r = await ask("off-2", `Add ${paneer.name} (${paneer.optionId}) to my 8:45 PM drop`);
  assert.deepEqual(r.errors, []);
  const upd = swiggy.state.updateCalls.at(-1);
  assert.equal(upd.restaurantId, "r3");
  assert.deepEqual(upd.cartItems, [{ menu_item_id: "m2", quantity: 1 }]);
  assert.equal(upd.addressId, "addr_hostelB");
  assert.equal(r.cart.couponCode, "FEAST");
  assert.equal(r.cart.couponDiscount, 20);
  assert.equal(r.cart.deliveryCharge, 38);
  assert.match(r.texts.at(-1), /FEAST saved Rs 20/);
});

test("offline: other restaurant asks before replacing the cart, then replaces on yes", async () => {
  const s = "off-3";
  const first = await ask(s, "Something spicy under ₹150");
  const roll = first.options.find((o: any) => o.name === "Test Roll"); // r1, cart holds r3
  const before = swiggy.state.updateCalls.length;
  const r = await ask(s, `Add ${roll.name} (${roll.optionId}) to my drop`);
  assert.equal(swiggy.state.updateCalls.length, before, "must not touch the cart before the student agrees");
  assert.match(r.texts.at(-1), /Replace it\?/);
  const yes = await ask(s, "yes replace");
  assert.equal(swiggy.state.cart.restaurantId, "r1");
  assert.equal(yes.cart.items[0].name, "Test Roll");
});

test("offline: start over flushes the cart; no order is ever placed", async () => {
  const r = await ask("off-3", "start over");
  assert.match(r.texts.at(-1), /Cart cleared/);
  assert.equal(swiggy.state.cart.lines.size, 0);
  assert.equal(swiggy.state.calls.some((c) => c.tool === "place_food_order"), false);
});

test("Claude adapter: tool_use / tool_result loop end to end", async () => {
  process.env.LLM_PROVIDER = "anthropic";
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.ANTHROPIC_BASE_URL = llm.url;
  const s = "claude-1";
  const r1 = await ask(s, "something spicy under 150");
  assert.equal(r1.provider, "anthropic");
  assert.deepEqual(r1.errors, []);
  assert.equal(r1.options.length, 2);
  const roll = r1.options.find((o: any) => o.name === "Test Roll");
  const r2 = await ask(s, `Add Test Roll (${roll.optionId}) to my drop`);
  assert.match(r2.texts.at(-1), /FEAST saved Rs 20/);

  const reqs = llm.requests.filter((q) => q.path === "/v1/messages");
  assert.equal(reqs[0].headers["x-api-key"], "test-key");
  assert.ok(reqs[0].body.tools.find((t: any) => t.name === "find_dishes").input_schema);
  assert.match(reqs[0].body.system, /Hostel B, 8:45 PM/);
  const withResult = reqs.find((q) => Array.isArray(q.body.messages.at(-1).content));
  const block = withResult.body.messages.at(-1).content[0];
  assert.equal(block.type, "tool_result");
  assert.match(block.tool_use_id, /^toolu_/);
});

test("OpenAI-compatible adapter (GPT / Gemini): tool_calls loop end to end", async () => {
  process.env.LLM_PROVIDER = "openai";
  process.env.OPENAI_API_KEY = "sk-test";
  process.env.OPENAI_BASE_URL = llm.url;
  const s = "gpt-1";
  const r1 = await ask(s, "something spicy under 150");
  assert.equal(r1.provider, "openai");
  assert.equal(r1.options.length, 2);
  const paneer = r1.options.find((o: any) => o.name === "Test Chilli Paneer");
  swiggy.state.cart = { restaurantId: null, lines: new Map(), coupon: null }; // Claude test left a Test Roll
  const r2 = await ask(s, `Add Test Chilli Paneer (${paneer.optionId})`);
  assert.deepEqual(r2.errors, []);
  assert.match(r2.texts.at(-1), /Coupon FEAST saved Rs 20/);

  const reqs = llm.requests.filter((q) => q.path === "/chat/completions");
  assert.equal(reqs[0].headers.authorization, "Bearer sk-test");
  assert.equal(reqs[0].body.messages[0].role, "system");
  assert.ok(reqs.some((q) => q.body.messages.some((m: any) => m.role === "tool")));
  process.env.LLM_PROVIDER = "offline";
});

test("DEMO_MODE: replays recorded Swiggy data, simulated cart, recorded coupon, zero network", async () => {
  const { etaCache } = await import("../lib/agent/session");
  const { resetDemoCart } = await import("../lib/swiggy/demoCart");
  etaCache.clear();
  resetDemoCart();
  process.env.DEMO_MODE = "1";
  process.env.RECORD_FIXTURES = "0";
  const callsBefore = swiggy.state.calls.length;

  const r1 = await ask("demo-1", "Something spicy under ₹150 for the 8:45 drop");
  assert.deepEqual(r1.errors, []);
  assert.deepEqual(r1.options.map((o: any) => o.name).sort(), ["Test Chilli Paneer", "Test Roll"]);
  assert.ok(r1.mcp.every((t: any) => t.source === "fixture"));

  const roll = r1.options.find((o: any) => o.name === "Test Roll");
  const r2 = await ask("demo-1", `Add Test Roll (${roll.optionId})`);
  assert.deepEqual(r2.errors, []);
  assert.equal(r2.cart.simulated, true);
  assert.equal(r2.cart.items[0].name, "Test Roll");
  assert.equal(r2.cart.itemTotal, 129);
  assert.equal(r2.cart.couponDiscount, 20, "discount comes from the recorded real apply_food_coupon");
  assert.ok(r2.mcp.some((t: any) => t.source === "simulated" && t.tool === "update_food_cart"));

  assert.equal(swiggy.state.calls.length, callsBefore, "demo mode must not call Swiggy");
  process.env.DEMO_MODE = "0";
});

test("seeded 8:45 slot: 9 orders, Rs 15 fee, 6 more = free", async () => {
  const { getSlot, slotSnapshot } = await import("../lib/slots");
  const s = slotSnapshot(getSlot());
  assert.equal(s.ordersInSlot, 9);
  assert.equal(s.fee, 15);
  assert.equal(s.toFree, 6);
});
