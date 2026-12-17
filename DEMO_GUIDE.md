# Hostel Drop: demo guide

How to run the prototype and film the ~3:30 video. Keep it on your laptop: **don't upload or
share the app or the video publicly** (Swiggy's rule). The video link stays unlisted.

## 1. Start it

```bash
npm install        # first time only
npm run sim        # then open http://localhost:3000
```

`npm run sim` runs the app on a simulator of Swiggy's Food MCP (no login needed). The right-hand
panel and the end card say so. Once Swiggy's live MCP works for us, use `npm run dev` instead
and sign in once on http://localhost:3000/dev.

Browser: Chrome or Edge, full screen (**F11**), zoom **100%**, a window of 1440×900 or larger.

## 2. Hidden controls

| Key | What it does |
|---|---|
| **P** | Presenter panel: demo clock, "Jump to" times, Send mess push, Rider enters OTP, Ops dashboard, Reset demo |
| **M** | Show / hide the "Under the hood" panel (Swiggy MCP calls) |
| **E** | End card |
| **Esc** | Close the end card |

Close the presenter panel (**P**) before you record each part.

## 3. Before every take

1. Press **P** → **Reset demo** (tap twice). The clock goes back to 7:30 PM and Hostel Drop is
   locked again.
2. Press **P** to close the panel.
3. Start screen recording (Windows: **Win + Alt + R**, or OBS).

## 4. Filming script

| # | Time | On screen | What to do |
|---|---|---|---|
| 1 | 0:00 | Slides | The problem: students skip the mess, ₹30–45 delivery, lonely late orders |
| 2 | 0:20 | Swiggy home | Tap **Unlock with Student Rewards** → **Verify with Student Rewards** → **Send code** (code fills itself) → pick **Beauki** → **Continue** → **Start using Hostel Drop** |
| 3 | 0:50 | Notification | Wait ~3 s for "Lauki sabzi at Beauki mess tonight?" and tap it. (If it doesn't come: **P** → **Send mess push**) |
| 4 | 1:00 | Hostel Drop | Point at the 8:45 PM Drop: 9 joined, ₹15 delivery, 6 more for FREE. Scroll to Mess Pulse, tap **Meh**: an extra **9:30 PM Drop** opens |
| 5 | 1:20 | Drop Buddy | Scroll up, tap **Ask Drop Buddy** → **Something spicy under ₹150** → tap **ADD** on a dish. The coupon applies by itself |
| 6 | 2:00 | Cart | **P** → **7:50 near cut-off**, close P → tap **View cart**. Show Hostel Drop vs Instant delivery → **Join 8:45 PM Drop** (you're the 15th order: delivery becomes FREE) |
| 7 | 2:25 | Tracking | **P** → **8:00 cut-off** (notification: Drop is full, ₹15 back) → **8:21 picked up** → **8:46 at Beauki** (big OTP) → **Rider enters OTP** → "Enjoy your meal!" → tap some stars |
| 8 | 3:00 | Ops dashboard | **P** → **Ops dashboard ↗**: cost per order ₹58 → ₹28, trips saved, forecast vs actual, kitchen tickets |
| 9 | 3:20 | End card | Back on the app tab, press **E** |

While filming, glance at the "Under the hood" panel now and then: it shows which Swiggy MCP
tool each tap used (orange = Swiggy MCP, purple = Drop Buddy AI, grey = pilot logic).

## 5. If something goes wrong

| Problem | Fix |
|---|---|
| Page looks stuck or old | Press **P** → **Reset demo**, then reload (**F5**) |
| Phone is cut off or tiny | Browser zoom to 100% (**Ctrl + 0**) and full screen (**F11**) |
| `Port 3000 is in use` | Close the other terminal running the app, then `npm run sim` again |
| Drop Buddy replies very simply | No AI key is set, so it uses the built-in planner. Fine for the video; or add a key to `.env.local` |
| Panel says "Swiggy rejected the token" | You're on `npm run dev` (live Swiggy). Use `npm run sim` |

More detail (live Swiggy setup, recording real data, how it's built): see `README.md`.
