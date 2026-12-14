# Hostel Drop prototype (Team Late Night Bytes, IIT Gandhinagar)

Private prototype for the Swiggy case competition. **Do not publish without Swiggy approval**:
run on localhost, or an unlisted, password-protected preview.

## Build plan (compressed: today is 14 Dec, submission 22 Dec)

| Step | Date | What gets built | Done when |
|---|---|---|---|
| **1 ✅** | 14 Dec | Next.js shell · Swiggy OAuth (PKCE + DCR) · MCP client · fixture recorder · fee / forecast / ops logic with tests | You sign in on /dev, see the Food tools, and `npm run record` fills `fixtures/` |
| **2 ✅** | 14 Dec | S3 Drop Buddy (LLM + tool calling over Food MCP) + MCP trace panel | "spicy, under 150, for the 8:45 drop" → real options → real cart → coupon applied |
| 3 | 16 Dec | S2 Home (Mess Pulse + fill meter) · S4 Checkout (alone vs Drop) · S5 Status + OTP · seeded slots | Full student journey clickable S2 → S5 |
| 4 | 17 Dec | S6 Rider run sheet · S7 Ops dashboard · "Simulated for pilot" tags | S7 numbers match slide 4 |
| 5 | 17–18 Dec | Demo mode polish · S1 onboarding (nice) · concept test with 15–20 students | Feedback logged |
| 6 | 19–20 Dec | Fix tester issues · record + edit video | One clean run under 4 minutes |
| — | 21–22 Dec | Buffer · submit PDF + unlisted video link | Submitted |

## Step 1: run it

Needs Node 20+ (22 recommended).

```bash
npm install
cp .env.example .env.local
npm test            # 20 tests: logic, OAuth, MCP client, fixtures, Drop Buddy (offline, Claude, GPT/Gemini, demo)
npm run dev         # http://localhost:3000  → opens Drop Buddy; setup page is /dev
```

On http://localhost:3000/dev:

1. **Connect Swiggy** → sign in with the team's Swiggy phone number + OTP. You come back to /dev.
2. **tools/list** → should list ~20 Food tools.
3. **get_addresses** → pick the Hostel B address. Save it in the Swiggy app first if it isn't there.
4. **search_restaurants / search_menu** → real restaurants near the hostel. The green/red pill marks
   which ones can make a 45-minute slot.
5. Watch the **MCP trace** fill up: this becomes the judge-facing trace panel in Step 2.

Then record fixtures for demo mode (read-only calls, nothing added to the cart):

```bash
npm run record                       # uses the account's default address
npm run record -- --address <id>     # or pick the hostel address explicitly
```

This also writes `fixtures/audit-summary.json`: restaurants per query that deliver in ≤40 and
≤45 min. Use it as a cross-check only: slide 1's app audit should still be done in the Swiggy app
at 8–9 pm.

To test with no network or login: set `DEMO_MODE=1` in `.env.local` and restart.

## Step 2: Drop Buddy + MCP trace

Open http://localhost:3000/buddy (sign in on /dev first).

1. Put one API key in `.env.local` and set `LLM_PROVIDER` to match (`anthropic`, `openai` or
   `gemini`). With no key it runs the **offline planner**, a rule-based stand-in that calls the
   same tools; the trace panel says "model: offline planner" so the video stays honest.
2. Tap one of the three suggestion chips (the filmed prompts) or type your own.
3. Drop Buddy searches real dishes (`search_menu`), checks which restaurants can make the 8:45
   slot (`search_restaurants` delivery time ≤ 45 min), and shows up to 3 cards.
4. **Add to drop** puts the dish in your **real Swiggy cart** (`update_food_cart`, then
   `get_food_cart`) and tries coupons (`fetch_food_coupons` → `apply_food_coupon`). A coupon
   only shows as a saving when the cart shows a discount above ₹0.
5. The **MCP trace** (side panel on a laptop screen, "Show MCP trace" button on a phone) lists
   every Swiggy call with its arguments and time. Purple lines are Drop Buddy's decisions;
   blue are the real Swiggy MCP tools they triggered. Tap a row to expand the arguments.
6. Type **"start over"** to empty the Swiggy cart after each run (it's your real cart).

### Recording for demo mode

With `RECORD_FIXTURES=1`, do one full live run of each filmed prompt, adding a dish each
time so a real coupon result is recorded. Then switch to `DEMO_MODE=1`: searches replay
from fixtures, and the cart runs locally (marked "demo cart" / "sim cart") using only recorded
dishes, prices and the recorded coupon discount. Nothing is made up; anything not recorded
fails with a clear message.

### How it's built

```
lib/agent/tools.ts     6 tools the model can call: find_dishes, show_options, add_to_drop,
                       find_and_apply_best_coupon, view_cart, clear_cart. No ordering tool.
lib/agent/run.ts       model → tools → model loop (max 8 steps), streams events to the UI
lib/agent/prompt.ts    system prompt with the live slot state (orders, fee, cutoff)
lib/llm/anthropic.ts   Claude Messages API (fetch)
lib/llm/openai.ts      OpenAI-compatible chat completions: GPT, Gemini, Groq, OpenRouter...
lib/llm/offline.ts     rule-based planner for no-key / no-network runs
lib/swiggy/normalize.ts  Swiggy payload → dish / cart / coupon shapes
lib/swiggy/demoCart.ts   demo-mode cart built from recorded menus
lib/slots.ts           seeded Hostel B slots (9 orders in the 8:45 drop → ₹15, 6 more = free)
app/buddy/page.tsx     S3 screen; components/TracePanel.tsx, components/FeeMeter.tsx
```

Safety rules in code, not just the prompt: options must be slot-eligible, in stock, in
budget; the cart is never replaced with another restaurant's food without a "yes"; there's
no tool that can place an order.

### Check on your first live run (I couldn't reach Swiggy from my side)

- **Prices in rupees or paise?** `toRupees()` in `lib/swiggy/normalize.ts` treats anything
  above ₹1,500 as paise. Look at one raw `search_menu` result on /dev and tell me which it is.
- **`update_food_cart` item shape.** It sends `{ menu_item_id, quantity }` and the whole
  desired cart for that restaurant each time. If Swiggy *adds* quantities instead of *setting*
  them, the cart will double up. Add the same dish twice and check.
- **Dishes with sizes/variants are skipped** for now (the docs don't list the variant
  fields). Send me one raw item with `variantsV2` and I'll add support.
- **Coupon code field.** Coupons are applied by `code`, else `coupon_code`, else `id`.

## What's in Step 1

```
lib/config.ts             env switches (DEMO_MODE, RECORD_FIXTURES, ALLOW_REAL_ORDER)
lib/swiggy/oauth.ts       discovery, dynamic client registration, PKCE, token exchange,
                          refresh with rotation, refresh at ≤60 s left, 401 → refresh once
lib/swiggy/mcp.ts         JSON-RPC client (Swiggy runs stateless JSON mode), result parsing,
                          trace log, demo replay, recording, real-order guard
lib/swiggy/fixtures.ts    record / replay (exact → same query → latest), phone redaction
lib/logic/fees.ts         Rs 30 → 15 → 0 meter, "N more = free", alone-fee comparison
lib/logic/forecast.ts     Mess Pulse forecast (brief §6), with an on-screen explanation line
lib/logic/ops.ts          Rs 58 vs Rs 27.75, slide-4 campus model, per-slot S7 numbers
app/dev/page.tsx          connection test page
app/api/auth/*            login, callback, status, logout
app/api/mcp/*             tools list, read-only tool calls + trace
scripts/record-fixtures.ts
tests/                    unit tests + a local mock of the documented Swiggy contract
```

### Design choices

- **No MCP SDK dependency.** Swiggy's servers run Streamable HTTP in stateless JSON mode: plain
  JSON-RPC over POST with a Bearer token, no sessions, no SSE. A ~300-line client speaks it
  directly, times every call for the trace panel, and was tested against a mock of the
  documented contract. If you'd rather use `@modelcontextprotocol/sdk`, only `lib/swiggy/mcp.ts`
  changes.
- **Single-user tokens on disk** (`.data/`, git-ignored). One team account drives the demo;
  a real login system is out of scope per the brief.
- **Orders are blocked by default.** `place_food_order`, `confirm_order`, `book_table` and
  `delete_address` return an error unless `ALLOW_REAL_ORDER=1`, and are never retried.
- **Slide-4 numbers are unit-tested.** The ₹83k / campus / month figure reproduces when Swiggy
  keeps ₹15.25 of the ₹30.25 saving (students get ₹15) plus ₹30 on each new order. The ~1,200
  rider-hours figure is matched with an assumed 25 minutes per avoided solo trip; it's marked as
  a team assumption in `ops.ts`.

### Known unknowns (check during your first real sign-in)

- **Redirect port.** Swiggy's docs allow `http://localhost` but don't mention ports. If
  sign-in fails with a redirect error on `:3000`, try running on port 80
  (`APP_URL=http://localhost`, `sudo npm run dev -- -p 80`), or email builders@swiggy.in.
- **Token request format.** The docs show a JSON body for `/auth/token`; that's what the client
  sends. If you get a 415, tell me and I'll switch it to form-encoded.
- **`update_food_cart` item shape** isn't fully documented. Step 2 starts by recording one real
  `search_menu` item with variants/addons and building the cart call from it.
- Carts are real on your account: the Step 2 agent will call `flush_food_cart` after each demo.
