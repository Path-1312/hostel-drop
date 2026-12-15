import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startMockSwiggy } from "./mock-swiggy";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hostel-drop-"));
process.env.HOSTEL_DROP_DATA_DIR = path.join(tmp, "data");
process.env.HOSTEL_DROP_FIXTURES_DIR = path.join(tmp, "fixtures");
process.env.APP_URL = "http://localhost:3000";

let mock: Awaited<ReturnType<typeof startMockSwiggy>>;

before(async () => {
  mock = await startMockSwiggy();
  process.env.SWIGGY_MCP_BASE = mock.url;
});
after(async () => {
  await mock.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("OAuth: DCR + PKCE sign-in, then refresh rotates tokens", async () => {
  const oauth = await import("../lib/swiggy/oauth");
  const authUrl = await oauth.beginLogin();
  const u = new URL(authUrl);
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("scope"), "mcp:tools");
  assert.equal(u.searchParams.get("redirect_uri"), "http://localhost:3000/api/auth/callback");

  const { code, state } = await mock.authorize(authUrl);
  await assert.rejects(oauth.finishLogin(code, "wrong-state"));
  // wrong state must not consume the pending login
  const tokens = await oauth.finishLogin(code, state);
  assert.ok(tokens.access_token);
  assert.equal(oauth.authStatus().signedIn, true);

  const before = tokens.refresh_token;
  const next = await oauth.refreshTokens();
  assert.notEqual(next.refresh_token, before);
  assert.equal(mock.state.refresh.has(before!), false);
});

test("MCP: initialize, tools/list, tools/call parsing", async () => {
  process.env.RECORD_FIXTURES = "1";
  const mcp = await import("../lib/swiggy/mcp");
  const tools = await mcp.listTools("food");
  assert.deepEqual(
    tools.map((t) => t.name),
    ["get_addresses", "search_restaurants", "search_menu", "place_food_order"],
  );
  assert.equal(mock.state.calls[0].method, "initialize");
  assert.equal(mock.state.calls[1].method, "notifications/initialized");

  const addr = await mcp.callTool("get_addresses", {});
  assert.equal(addr.ok, true);
  assert.equal(addr.data.addresses[0].id, "addr_hostelB");
  assert.equal(addr.source, "live");

  const menu = await mcp.callTool("search_menu", { query: "paneer roll", addressId: "addr_hostelB" });
  assert.equal(menu.ok, true, "envelope in text block is parsed");
  assert.equal(menu.data.items[0].price, 129);

  const bad = await mcp.callTool("search_restaurants", { query: "" });
  assert.equal(bad.ok, false);
  assert.match(bad.error!, /query cannot be empty/);
});

test("MCP: 401 triggers one refresh and a retry", async () => {
  const mcp = await import("../lib/swiggy/mcp");
  mock.state.expireNextAccess = true;
  const r = await mcp.callTool("search_restaurants", { query: "thali", addressId: "addr_hostelB" });
  assert.equal(r.ok, true);
  assert.equal(r.data.restaurants.length, 2);
});

test("Safety: place_food_order is blocked and never reaches Swiggy", async () => {
  const mcp = await import("../lib/swiggy/mcp");
  const n = mock.state.calls.length;
  const r = await mcp.callTool("place_food_order", { addressId: "addr_hostelB" });
  assert.equal(r.ok, false);
  assert.match(r.error!, /blocked/);
  assert.equal(mock.state.calls.length, n);
  const last = mcp.getTrace().at(-1)!;
  assert.equal(last.source, "blocked");
});

test("Fixtures: recorded with phone redacted, replayed in DEMO_MODE", async () => {
  const fixturesDir = process.env.HOSTEL_DROP_FIXTURES_DIR!;
  const addrFile = fs.readFileSync(path.join(fixturesDir, "food/get_addresses/_latest.json"), "utf8");
  assert.equal(addrFile.includes("9876543210"), false, "phone number must be redacted");
  assert.ok(addrFile.includes("XXXXXXXXXX"));

  process.env.DEMO_MODE = "1";
  const mcp = await import("../lib/swiggy/mcp");
  const n = mock.state.calls.length;

  const exact = await mcp.callTool("search_menu", { query: "Paneer Roll ", addressId: "addr_hostelB" });
  assert.equal(exact.source, "fixture");
  assert.equal(exact.fixtureMatch, "exact");
  assert.equal(exact.data.items[0].name, "Test Roll");

  const otherAddress = await mcp.callTool("search_menu", { query: "paneer roll", addressId: "other" });
  assert.equal(otherAddress.fixtureMatch, "same-args");
  const vegVariant = await mcp.callTool("search_menu", { query: "paneer roll", addressId: "addr_hostelB", vegFilter: 1 });
  assert.equal(vegVariant.fixtureMatch, "same-query");

  // a search that wasn't recorded must NOT be answered with another search's results
  const unrecorded = await mcp.callTool("search_restaurants", { query: "dosa", addressId: "x" });
  assert.equal(unrecorded.ok, false);
  assert.match(unrecorded.error!, /"dosa" wasn't recorded/);
  assert.match(unrecorded.error!, /Recorded searches: thali/);
  // calls about nothing specific may still reuse the latest recording
  const addrAgain = await mcp.callTool("get_addresses", {});
  assert.equal(addrAgain.ok, true);

  const tools = await mcp.listTools("food");
  assert.equal(tools.length, 4);

  const none = await mcp.callTool("get_restaurant_menu", { restaurantId: "zz", addressId: "x" });
  assert.equal(none.ok, false);
  assert.match(none.error!, /wasn.t recorded/);

  assert.equal(mock.state.calls.length, n, "demo mode makes no network calls");
  process.env.DEMO_MODE = "0";
});
