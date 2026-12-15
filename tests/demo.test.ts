// Demo mode replays the right search for each filmed prompt, and never a different search.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { startMockSwiggy } from "../tests/mock-swiggy";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hostel-drop-demo-"));
Object.assign(process.env, { HOSTEL_DROP_DATA_DIR: path.join(tmp, "d"), HOSTEL_DROP_FIXTURES_DIR: path.join(tmp, "f"), APP_URL: "http://localhost:3000", RECORD_FIXTURES: "1", DEMO_MODE: "0", LLM_PROVIDER: "offline" });
let sw: any;
before(async () => { sw = await startMockSwiggy(); process.env.SWIGGY_MCP_BASE = sw.url; const o = await import("../lib/swiggy/oauth"); const { code, state } = await sw.authorize(await o.beginLogin()); await o.finishLogin(code, state); });
after(() => sw.close());
const ask = async (sid: string, t: string) => { const { runBuddy } = await import("../lib/agent/run"); const ev: any[] = []; await runBuddy(sid, t, (e) => ev.push(e)); return { names: ev.filter((e) => e.type === "options").flatMap((e) => e.options.map((o: any) => o.name)), texts: ev.filter((e) => e.type === "text").map((e) => e.text) }; };
const P = ["spicy, under 150, for the 8:45 drop", "something light and veg, under 120", "biryani for me and my roommate under 300"];
test("three filmed prompts: different dishes live, same dishes in demo mode; unrecorded search says so", async () => {
  const live = []; for (const [i, p] of P.entries()) live.push((await ask("L" + i, p)).names);
  assert.deepEqual(live, [
    ["Test Chilli Paneer", "Test Roll"],
    ["Test Dal Khichdi", "Test Masala Khichdi"],
    ["Test Chicken Biryani", "Test Veg Biryani"], // Rs 289 family biryani is over Rs 150 each
  ]);
  const { searchSlotDishes, resetEtaCache } = await import("../lib/agent/dishes");
  resetEtaCache();
  for (const q of ["chilli paneer", "schezwan", "khichdi", "dal rice", "biryani"]) await searchSlotDishes({ addressId: "addr_hostelB", query: q, maxEtaMinutes: 45 });
  for (const q of ["khichdi", "dal rice"]) await searchSlotDishes({ addressId: "addr_hostelB", query: q, vegOnly: true, maxEtaMinutes: 45 });
  resetEtaCache();
  process.env.DEMO_MODE = "1"; process.env.RECORD_FIXTURES = "0";
  const demo: string[][] = [];
  const said: string[] = [];
  for (const [i, p] of P.entries()) {
    const r = await ask("D" + i, p);
    demo.push(r.names);
    said.push(r.texts.at(-1));
  }
  assert.deepEqual(demo, live, "each chip replays its own recorded search");
  assert.match(said[1], /"khichdi" under Rs 120, veg only/);
  assert.match(said[2], /Rs 150 each \(Rs 300 for two\)/);

  const miss = await ask("M", "pizza under 200");
  assert.match(miss.texts.at(-1)!, /"pizza" wasn't recorded/);
  assert.deepEqual(miss.names, [], "no dishes from another search");
});
