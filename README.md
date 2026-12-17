# Hostel Drop prototype (Team Late Night Bytes, IIT Gandhinagar)

Private prototype for the Swiggy case competition. **Do not publish without Swiggy approval**:
run on localhost, or an unlisted, password-protected preview.

## Build plan (submission 22 Dec, 23:59 IST)

| Step | Date | What gets built | Status |
|---|---|---|---|
| 1 | 14 Dec | Next.js shell · Swiggy OAuth (PKCE + DCR) · MCP client · fixture recorder · fee / forecast / ops logic with tests | ✅ |
| 2 | 14 Dec | Drop Buddy (LLM + tool calling over Food MCP) + MCP trace | ✅ |
| 3 | 14 Dec | Student journey · Mess Pulse · fill meter · checkout · status + OTP | ✅ |
| 4 | 15 Dec | Rider run sheet · Ops dashboard | ✅ |
| **5** | 17 Dec | **Rebuilt as a Swiggy-style app on a filming stage** (below) · student verification · restaurant menus · dev mock | ✅ |
| 6 | 18–20 Dec | Sign in, `npm run record` at 8–9 pm, concept test, record + edit the video | to do |
| — | 21–22 Dec | Buffer · submit PDF + unlisted video link | to do |

## Run it

Needs Node 20+ (22 recommended).

```bash
npm install
cp .env.example .env.local
npm test            # 42 tests
npm run dev         # http://localhost:3000
```

Three ways to drive it:

| Mode | How | MCP rail tag | Film it? |
|---|---|---|---|
| **Live** | sign in on `/dev` (Connect Swiggy, phone + OTP), then `npm run dev` | `live` | ✅ best |
| **Replay** | `DEMO_MODE=1` in `.env.local` after `npm run record` | `recorded` / `demo cart` | ✅ fallback if Swiggy is slow |
| **Simulator** | `npm run sim` (no login, no network) | `simulated` | ✅ if live Swiggy MCP isn't available: rail and end card say it's a simulator |
| **Dev mock** | `npm run dev:mock` | `dev mock` | ❌ same simulator, for UI work |

`npm run sim` starts a local simulator of Swiggy's documented Food MCP (`scripts/dev-swiggy.ts`:
same OAuth, tool names, arguments and response shapes), signs in to it automatically, and keeps
its tokens in `.data-dev/` so your real sign-in in `.data/` is untouched. Its restaurants, menus,
prices and coupons are invented. The rail header and every row say "simulated", and the end card
says the film was made on a simulator because production access was pending with Swiggy.

**Live Swiggy MCP status (17 Dec):** sign-in works, but every tool call returns
`401 Unauthorized: HAProxy headers required in production (X-TID, X-Token, X-User-Id)`.
Swiggy's gateway accepts the token (`initialize` succeeds) but doesn't forward the user to the
food server, so it has to be fixed on Swiggy's side (emailed builders@swiggy.in). One thing worth
trying: set `SWIGGY_OAUTH_RESOURCE=1` in `.env.local`, restart, and **Reconnect Swiggy** on `/dev`.
This sends the MCP spec's `resource` parameter at sign-in. If sign-in fails or `/dev` still says
"MCP rejects token", remove the line and film with `npm run sim`.

## The demo app (Step 5)

Open http://localhost:3000 on a laptop. The phone sits in the middle; the **MCP rail** ("Under
the hood") on the right shows every Swiggy MCP call in plain English, plus Drop Buddy's
decisions (purple) and pilot logic (grey). Click a rail row to see its arguments. In a
phone-width window it runs full screen without the frame.

| Screen | URL | Real on Swiggy MCP | Simulated for the pilot |
|---|---|---|---|
| S0 Swiggy home | `/` | restaurants near the hostel (`search_restaurants`) | the Hostel Drop banner |
| S1 Student verification | `/verify` | – | Student Rewards email + OTP (the code fills itself in), hostel choice (Aibaan and Beauki are live; the other 10 IITGN hostels say "Coming soon") |
| S2 Hostel Drop home | `/drop` | "Ready for 8:45" picks (`search_menu` + delivery times), kitchens list, cart | slots, fill meter, Mess Pulse ratings + forecast |
| S3 Restaurant menu | `/restaurant/[id]` | `get_restaurant_menu`; ADD → `update_food_cart` / `get_food_cart` | "Cooks to the Drop" badge |
| S4 Drop Buddy | `/buddy` | `search_menu`, `search_restaurants`, cart, `fetch_food_coupons` → `apply_food_coupon` | – |
| S5 Cart | `/cart` | real cart, coupons, `get_payment_options` (shown, not used) | Drop vs Instant, joining |
| S6–S7 Tracking + hand-off | `/order/[id]` | the order is your real cart, then `flush_food_cart` | batching, rider, route, OTP, refund, rating |
| Ops | `/ops` | – | Swiggy's view: KPIs, Drops table, cost per order, forecast vs actual, Mess Pulse, kitchen tickets, rider runs, scale |
| Rider run sheet (old UI) | `/rider` | – | kept from Step 4 |

**Stage keys** (nothing on screen gives them away):

| Key | What it does |
|---|---|
| **P** | presenter panel: demo clock (play, ×15 / ×60, +5, +1), jump to a beat, send the Mess Pulse push, "Rider enters OTP", open Ops, reset |
| **M** | show / hide the MCP rail |
| **E** | end card: what's real on Swiggy MCP and what's simulated, including "`place_food_order` is never called" |
| **Esc** | close panels |

**Reset demo** (P, then tap it twice) puts the clock back to 7:30 PM, empties the Swiggy cart,
clears chats and the rail, and locks Hostel Drop again so S1 can be filmed.

Food photos where Swiggy sends no `imageUrl` come from Wikimedia Commons and are credited in
`public/food/CREDITS.md`. The "Swiggy" wordmark is plain styled text, not Swiggy's logo.

### Filming script (~3:30)

Use a 1440×900 or larger window, browser full screen (F11), zoom 100%. Reset first.

| Time | Beat | Do |
|---|---|---|
| 0:00 | Problem | slides (mess skip, ₹30–45 delivery, lonely late orders) |
| 0:20 | Swiggy home | banner "Hostel Drop: real meals, ₹0–15 delivery" → **Unlock with Student Rewards** → Send code → Beauki → Start |
| 0:50 | Mess Pulse | the push "Lauki sabzi at Beauki mess tonight?" lands (or P → Send mess push) → tap it → 8:45 Drop at 9/15, ₹15 → rate dinner **Meh** → an extra **9:30 PM Drop** opens; the rail shows the forecast |
| 1:20 | Drop Buddy | "Something spicy under ₹150" → 3 dishes that make the slot → **ADD** → cart + coupon on the rail |
| 2:00 | Cart | P → **7:50 near cut-off** → View cart → Drop (14/15, you'd make it FREE) vs Instant → **Join 8:45 PM Drop**. Rail: `place_food_order` not called |
| 2:25 | Tracking | P → 8:00 cut-off (push: Drop is full, ₹15 back) → 8:21 (rider picked up from the kitchens) → 8:46 at Beauki (OTP) → **Rider enters OTP** → Enjoy your meal, rate |
| 3:00 | Ops | P → Ops ↗: ₹58 → ₹28 per order, trips saved, forecast vs actual, kitchen tickets |
| 3:20 | End card | **E** |

Optional beat: S2 → Browse kitchens → a restaurant menu (`get_restaurant_menu`) → ADD.

### Before filming (live or replay)

1. In `.env.local`, add an LLM key and set `LLM_PROVIDER` (`anthropic`, `openai` or `gemini`).
   With no key, Drop Buddy uses the offline planner, and the rail says so.
2. `npm run dev` → `/dev` → **Connect Swiggy** with the team phone. Save the Beauki hostel
   address in the Swiggy app first; set `HOSTEL_ADDRESS_ID` if it isn't the default.
3. At 8–9 pm from the hostel address, run `npm run record` (see below).
4. Run the concept test with 15–20 students on the laptop (localhost only).

### Recording fixtures

`npm run record` makes the same calls the app makes: restaurant searches, every Drop Buddy and
"Ready for 8:45" dish search with delivery-time lookups, menus for up to 14 nearby restaurants
plus the slot cluster, coupons and payment options. To record real coupon discounts it briefly
puts one dish from 4 kitchens in the team cart, applies the suggested coupon, then empties the
cart (`npm run record -- --no-cart` skips this). It never places an order. It also writes
`fixtures/audit-summary.json`; the nearest kitchens in it become the classmates' kitchens on
the seeded Drops (placeholders "City kitchen 1–3" until then).

Demo mode never swaps in another search's results: anything not recorded says so.

### The seeded evening

| Clock | What you see |
|---|---|
| 7:30 PM | 8:45 Drop at **9/15**, ₹15, "6 more for FREE", closes 8:00. Beauki dinner rating **2.5** (4 ratings) |
| rate dinner **Meh** | average → **2.4**, forecast **~26** (over 25) → extra 9:30 PM Drop |
| 7:50 PM | meter at **14/15**; joining makes it **15** → delivery **FREE** for the whole Drop |
| 8:00 → 8:46 | batched 8:00 · cooking 8:05 · picked up 8:20 · Aibaan 8:43 · Beauki 8:46 |

**How runs are planned.** At cut-off a slot's orders are split into runs of ~4, never more than 5.
Each order goes to the run that doesn't yet visit its kitchen and still needs an order for its
hostel, so a run picks up from several kitchens and drops at both hostels. Simple and
explainable on purpose: a real dispatch algorithm is out of scope (brief section 3).

**Ops numbers:**
- Cost per order = ₹58 × 1.5 ÷ orders per run + ₹6 (4 per run → ₹27.75).
- Trips saved = orders − runs, for slots past cut-off.
- To students = (₹30 standard fee − the fee the Drop ended on) × orders.
- Forecast = Mess Pulse skip-the-mess orders × 40% (slide 4's share that moves to Drops).
- **Heads-up for the pitch:** a *full* Drop (free delivery) passes ₹30 of the ₹30.25 saving to
  students, so Swiggy keeps almost nothing on that slot. The ₹15 tier is where the deck's
  "half back to students" holds. Ops shows this honestly ("Swiggy keeps ₹X").

### Rules in the code

- **Joining is a dry run** (brief section 5): the cart screen re-reads your real cart from Swiggy, saves it
  on the Drop order with a 4-digit OTP, then empties the Swiggy cart (`flush_food_cart`).
  `place_food_order` is never called.
- **Fee rule** (deck slide 2): you pay the fee shown when you join; as the drop fills, the fee
  falls for everyone and the tracking screen shows the refund.
- **"Order alone" uses Swiggy's own numbers**: the real cart's delivery charge and `to_pay`.
  If Swiggy shows no delivery fee, it says "₹30–45".
- **No joining after cut-off**, and only once per drop.
- **Mess Pulse** uses the brief's formula with the hostel's live average rating; the menu score
  (1.3 for lauki-dal) is seeded for now. The 9:30 slot opens only while the forecast is above 25.
- Classmates' orders come from the 3 nearest real kitchens in `fixtures/audit-summary.json`
  (placeholders "City kitchen 1–3" until you run `npm run record`).

## Step 2: Drop Buddy + MCP trace

Open http://localhost:3000/buddy (sign in on /dev first).

1. Put one API key in `.env.local` and set `LLM_PROVIDER` to match (`anthropic`, `openai` or
   `gemini`). With no key it runs the **offline planner**, a rule-based stand-in that calls the
   same tools; the trace panel says "model: offline planner" so the video stays honest.
2. Tap one of the three suggestions ("Something spicy under ₹150", "Light and veg, under ₹120",
   "Biryani for me and my roommate, ₹300 total") or type your own.
3. Drop Buddy searches real dishes (`search_menu`), checks which restaurants can make the 8:45
   slot (`search_restaurants` delivery time ≤ 45 min), and shows up to 3 cards.
4. **Add to drop** puts the dish in your **real Swiggy cart** (`update_food_cart`, then
   `get_food_cart`) and tries coupons (`fetch_food_coupons` → `apply_food_coupon`). A coupon
   only shows as a saving when the cart shows a discount above ₹0.
5. The **MCP rail** lists every Swiggy call with a one-line summary, its time and arguments.
   Purple rows are Drop Buddy's decisions; orange rows are the Swiggy MCP tools they triggered.
6. Type **"start over"** (or use Reset demo) to empty the Swiggy cart after each run: it's your
   real cart. The new-chat button only clears the conversation.

### Recording for demo mode

`npm run record` covers the filmed prompts and records real coupon results (see above).
Then switch to `DEMO_MODE=1`: searches replay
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
lib/store.ts           seeded slots (9 orders in the 8:45 Drop → ₹15, 6 more = free), pushes, profile
app/(phone)/*          the phone screens; components/stage/* is the stage, rail, presenter, end card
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
