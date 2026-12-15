# Hostel Drop prototype (Team Late Night Bytes, IIT Gandhinagar)

Private prototype for the Swiggy case competition. **Do not publish without Swiggy approval**:
run on localhost, or an unlisted, password-protected preview.

## Build plan (compressed: today is 14 Dec, submission 22 Dec)

| Step | Date | What gets built | Done when |
|---|---|---|---|
| **1 ✅** | 14 Dec | Next.js shell · Swiggy OAuth (PKCE + DCR) · MCP client · fixture recorder · fee / forecast / ops logic with tests | You sign in on /dev, see the Food tools, and `npm run record` fills `fixtures/` |
| **2 ✅** | 14 Dec | S3 Drop Buddy (LLM + tool calling over Food MCP) + MCP trace panel | "spicy, under 150, for the 8:45 drop" → real options → real cart → coupon applied |
| **3 ✅** | 14 Dec | S2 Home (Mess Pulse + fill meter) · S4 Checkout (alone vs Drop) · S5 Status + OTP · seeded slots | Full student journey clickable S2 → S5 |
| **4 ✅** | 15 Dec | S6 Rider run sheet · S7 Ops dashboard · "Simulated for pilot" tags | S7 numbers match slide 4 |
| 5 | 17–18 Dec | Demo mode polish · S1 onboarding (nice) · concept test with 15–20 students | Feedback logged |
| 6 | 19–20 Dec | Fix tester issues · record + edit video | One clean run under 4 minutes |
| — | 21–22 Dec | Buffer · submit PDF + unlisted video link | Submitted |

## Step 1: run it

Needs Node 20+ (22 recommended).

```bash
npm install
cp .env.example .env.local
npm test            # 42 tests: logic, OAuth, MCP client, fixtures, Drop Buddy, slots, Mess Pulse, joining, runs, ops
npm run dev         # http://localhost:3000  → S2 Home; setup page is /dev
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

## Step 4: S6 Rider run sheet + S7 Ops dashboard

| Screen | URL | What it shows (all simulated for pilot) |
|---|---|---|
| S6 Rider run sheet | `/rider` (linked from S5) | your run: rider, 4 kitchen pickups, Hostel A then Hostel B, orders + bags per stop, OTP entry, earnings |
| S7 Ops dashboard | `/ops` (Home → "Ops") | cost per order Rs 58 → Rs 27.75, trips saved, money passed to students, fill rate, forecast vs actual, Mess Pulse per hostel, slots table, slide-4 scale |

**How runs are planned.** At cut-off the slot's orders are split into runs of ~4 (slide 4),
never more than 5 (brief: 4–5 per rider). Each order goes to the run that doesn't yet visit its
kitchen and still needs an order for its hostel, so a run picks up from several kitchens and drops
at both hostels. Pickups happen 8:12–8:20, Hostel A at 8:43, Hostel B at 8:46. Simple and
explainable on purpose: a real dispatch algorithm is out of scope (brief section 3).

**Video beat (S5 → S6):** after joining, tap "⏩ Skip to next stage" twice on S5 → "See the run
sheet". The run shows 4 pickups then Hostel A and Hostel B. Use "⏩ Skip to next stop" to reach
Hostel A ("Simulate the other students' OTPs"), then Hostel B: type the OTP from S5 → "✓ You: 1
bag handed over". S5 then says "Collected at 8:46 PM".

**Run earnings** use the deck's cost assumptions: Rs 87 trip (Rs 58 × 1.5) + Rs 6 per drop = Rs 111
for ~38 min (≈ Rs 178/hour) vs the same 4 orders as solo trips: Rs 232 for ~100 min (≈ Rs 139/hour).
Labelled illustrative on screen.

**S7 numbers:**
- Cost / order = Rs 58 × 1.5 ÷ orders per run + Rs 6 (4 per run → Rs 27.75).
- Trips saved = orders − runs, for slots past cut-off.
- To students = (Rs 30 standard fee − the fee the drop ended on) × orders.
- Forecast = Mess Pulse skip-the-mess orders × 40% (slide 4's share that moves to Drops);
  actual = seeded classmates + you. Lunch has its own seeded mess menu and ratings; late night
  uses tonight's dinner rating.
- **Heads-up for the pitch:** a *full* drop (free delivery) passes Rs 30 of the Rs 30.25 saving
  to students, so Swiggy keeps almost nothing on that slot. The Rs 15 tier is where the deck's
  "half back to students" holds. S7 shows this honestly ("Swiggy keeps Rs X").

## Step 3: the student journey (S2 → S3 → S4 → S5)

| Screen | URL | What's real (Swiggy MCP) | What's simulated (tagged on screen) |
|---|---|---|---|
| S2 Home | `/` | 3 picks: `search_menu` + `search_restaurants` | mess menu, ratings, forecast, slots, fill meter, budget |
| S3 Drop Buddy | `/buddy` | search, cart, coupons (Step 2) | slot state it reads |
| S4 Checkout | `/checkout` | `get_food_cart`, `get_payment_options` (shown only), coupons | Drop fee, joining |
| S5 Status | `/status` | the order is built from your real cart | timeline, rider, OTP |

### The demo clock (dark bar at the top)

Slots, classmates joining and the delivery timeline follow a **demo clock**, not the real time.
It starts **paused at 7:30 PM**. **▶** plays it, **×15** sets the speed (×15 = one demo minute
every 4 seconds), **+5m** skips ahead, **↺** (tap twice) resets everything to 7:30 PM, empties
the Swiggy cart and clears the chats.

### The video beats are built into the seed data

| Clock | What you see |
|---|---|
| 7:30 PM | 8:45 drop at **9/15**, Rs 15, "6 more = FREE", closes 8:00. Hostel B rating **2.5** (4 ratings) |
| rate dinner **2★** | average → **2.4**, forecast ~25 → **~26** (over 25), banner "8:45 PM Drop open, extra 9:30 PM Drop added" |
| 7:50 PM | meter at **14/15** on S4; joining makes it **15** → delivery **FREE** for the whole drop |
| 7:56 PM | 16th order joins |
| 8:00 → 8:46 | batched 8:00 · cooking 8:05 · picked up 8:20 (4 kitchens) · Hostel A 8:43 · Hostel B 8:46 |

Recording tip: chat with Drop Buddy with the clock paused, then **+5m** to 7:50 (or press ▶ at
×15) before tapping **Review & join**. On S5, "⏩ Skip to next stage" walks the timeline.

### Rules in the code

- **Joining is a dry run** (brief section 5): S4 re-reads your real cart from Swiggy, saves it
  on the Drop order with a 4-digit OTP, then empties the Swiggy cart (`flush_food_cart`).
  `place_food_order` is never called.
- **Fee rule** (deck slide 2): you pay the fee shown when you join; as the drop fills, the fee
  falls for everyone and S5 shows the refund.
- **"Order alone" uses Swiggy's own numbers**: the real cart's delivery charge and `to_pay`.
  If Swiggy shows no delivery fee, it says "~Rs 30–45 (estimated)".
- **No joining after cut-off**, and only once per drop.
- **Mess Pulse** uses the brief's formula with the hostel's live average rating; the menu score
  (1.3 for lauki-dal) is seeded for now. The 9:30 slot opens only while the forecast is above 25.
- Classmates' orders come from the 3 nearest real kitchens in `fixtures/audit-summary.json`
  (placeholders "City kitchen 1–3" until you run `npm run record`).

### Re-record fixtures

`npm run record` now runs the same dish search Drop Buddy uses (including the delivery-time
lookups) for the S2 picks, the 3 filmed prompts and the offline planner's fallbacks, plus
`get_payment_options`. Run it again on your machine before filming.

**Demo mode never swaps in another search's results.** A search that wasn't recorded says
so ("Demo mode: the search "pizza" wasn't recorded… Recorded searches: …") instead of showing
dishes from some other search. Fixtures from the Step 1 recorder don't include the delivery-time
lookups or the "biryani" search, so with those, Home picks and some chips will say "not
recorded" until you run `npm run record` again.

## Step 2: Drop Buddy + MCP trace

Open http://localhost:3000/buddy (sign in on /dev first).

1. Put one API key in `.env.local` and set `LLM_PROVIDER` to match (`anthropic`, `openai` or
   `gemini`). With no key it runs the **offline planner**, a rule-based stand-in that calls the
   same tools; the trace panel says "model: offline planner" so the video stays honest.
2. Tap one of the three suggestion chips (the brief's filmed prompts: "spicy, under 150, for
   the 8:45 drop", "something light and veg, under 120", "biryani for me and my roommate
   under 300") or type your own.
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
