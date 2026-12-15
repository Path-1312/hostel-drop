/** S2 "Picks that make the 8:45 drop": one good dish each from 3 searches (real Swiggy MCP). */
import { config } from "./config";
import { hostelAddressId } from "./swiggy/address";
import { searchSlotDishes, addable, type SlotDish } from "./agent/dishes";
import { slotView, budgetView } from "./store";

const QUERIES = ["paneer roll", "chicken biryani", "masala dosa"];
const VEG_QUERIES = ["paneer roll", "veg thali", "masala dosa"];
const TTL_MS = 10 * 60 * 1000;

const g = globalThis as unknown as { __hdPicks?: Map<string, { at: number; picks: SlotDish[] }> };
const cache = () => (g.__hdPicks ??= new Map());

export async function slotPicks(slotId: string): Promise<{ picks: SlotDish[]; error?: string }> {
  const slot = slotView(slotId);
  const veg = budgetView().diet === "veg";
  const key = `${slotId}:${veg}`;
  const hit = cache().get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { picks: hit.picks };

  const addressId = await hostelAddressId();
  const results = await Promise.all(
    (veg ? VEG_QUERIES : QUERIES).map((query) =>
      searchSlotDishes({ addressId, query, vegOnly: veg, maxPrice: 250, maxEtaMinutes: slot.maxEtaMinutes }),
    ),
  );
  const picks: SlotDish[] = [];
  const errors: string[] = [];
  let unknownEta = 0;
  for (const r of results) {
    if (!r.ok) {
      errors.push(r.error);
      continue;
    }
    unknownEta += r.dishes.filter((d) => d.slotEligible === null).length;
    const best = r.dishes.find((d) => addable(d) && !picks.some((p) => p.menuItemId === d.menuItemId));
    if (best) picks.push(best);
  }
  if (picks.length) cache().set(key, { at: Date.now(), picks });
  let error: string | undefined;
  if (!picks.length) {
    error =
      errors[0] ??
      (unknownEta && config.demoMode
        ? "Demo mode: these restaurants' delivery times weren't recorded. Run npm run record."
        : unknownEta
          ? "Couldn't confirm delivery times for nearby restaurants. Try again in a minute."
          : "No dishes near the hostel make this slot right now.");
  }
  return { picks, error };
}

export function clearPicks() {
  cache().clear();
}
