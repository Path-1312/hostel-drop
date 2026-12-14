/**
 * Dishes that can make a Drop slot. search_menu has no delivery time, so restaurant
 * ETAs come from search_restaurants (cached). Used by Drop Buddy and the S2 picks.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { callTool } from "../swiggy/mcp";
import { toMenuItem, type MenuItem } from "../swiggy/normalize";

const MAX_ETA_LOOKUPS = 4;

const etaCache = ((globalThis as any).__hdEta ??= new Map<string, number | null>()) as Map<string, number | null>;
export const etaKey = (addressId: string, restaurantId: string) => `${addressId}:${restaurantId}`;
export { etaCache };

export interface SlotDish extends MenuItem {
  etaMinutes: number | null;
  slotEligible: boolean | null; // null = ETA unknown
}

/**
 * DEMO_MODE: learn every restaurant's delivery time from all recorded search_restaurants
 * fixtures, so a dish whose ETA lookup wasn't recorded word-for-word still gets its real ETA.
 */
const warmed = ((globalThis as any).__hdEtaWarm ??= new Set<string>()) as Set<string>;
function warmFromFixtures(addressId: string) {
  if (warmed.has(addressId)) return;
  warmed.add(addressId);
  const dir = path.join(config.fixturesDir, "food", "search_restaurants");
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const f = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
      const env = f.result?.structuredContent ?? JSON.parse(f.result?.content?.[0]?.text ?? "null");
      for (const r of env?.data?.restaurants ?? []) {
        const k = etaKey(addressId, String(r.id));
        if (r?.id != null && typeof r.deliveryTimeMinutes === "number" && !etaCache.has(k)) {
          etaCache.set(k, r.deliveryTimeMinutes);
        }
      }
    } catch {
      /* skip unreadable fixture */
    }
  }
}

export function resetEtaCache() {
  etaCache.clear();
  warmed.clear();
}

// one lookup per restaurant even when several searches run at once (S2 picks run 3)
const inflight = ((globalThis as any).__hdEtaInflight ??= new Map<string, Promise<number | null>>()) as Map<
  string,
  Promise<number | null>
>;

function lookupEta(addressId: string, restaurantId: string, restaurantName: string): Promise<number | null> {
  const key = etaKey(addressId, restaurantId);
  if (etaCache.has(key)) return Promise.resolve(etaCache.get(key)!);
  const nameKey = `${addressId}:name:${restaurantName.toLowerCase()}`;
  let p = inflight.get(key) ?? inflight.get(nameKey);
  if (!p) {
    p = fetchEta(addressId, restaurantId, restaurantName).finally(() => {
      inflight.delete(key);
      inflight.delete(nameKey);
    });
    inflight.set(key, p);
    inflight.set(nameKey, p);
  }
  return p.then(() => etaCache.get(key) ?? null);
}

async function fetchEta(addressId: string, restaurantId: string, restaurantName: string) {
  const key = etaKey(addressId, restaurantId);
  const r = await callTool("search_restaurants", { query: restaurantName, addressId });
  for (const rest of r.data?.restaurants ?? []) {
    if (rest?.id != null && typeof rest.deliveryTimeMinutes === "number") {
      etaCache.set(etaKey(addressId, String(rest.id)), rest.deliveryTimeMinutes);
    }
  }
  if (!etaCache.has(key)) {
    const byName = (r.data?.restaurants ?? []).find(
      (x: any) => String(x?.name).toLowerCase() === restaurantName.toLowerCase(),
    );
    etaCache.set(key, typeof byName?.deliveryTimeMinutes === "number" ? byName.deliveryTimeMinutes : null);
  }
  return etaCache.get(key)!;
}

export async function searchSlotDishes(opts: {
  addressId: string;
  query: string;
  maxPrice?: number | null;
  vegOnly?: boolean;
  maxEtaMinutes: number;
}): Promise<{ ok: true; dishes: SlotDish[]; found: number } | { ok: false; error: string }> {
  const r = await callTool("search_menu", {
    query: opts.query,
    addressId: opts.addressId,
    ...(opts.vegOnly ? { vegFilter: 1 } : {}),
  });
  if (!r.ok) return { ok: false, error: r.error ?? "search_menu failed" };

  const items = ((r.data?.items ?? []) as any[])
    .map(toMenuItem)
    .filter((i): i is MenuItem => !!i && i.inStock)
    .filter((i) => (opts.maxPrice ? i.price != null && i.price <= opts.maxPrice : true))
    .filter((i) => (opts.vegOnly ? i.isVeg !== false : true))
    .slice(0, 12);

  if (config.demoMode) warmFromFixtures(opts.addressId);
  const toCheck = [...new Map(items.map((i) => [i.restaurantId, i.restaurantName])).entries()]
    .filter(([id]) => !etaCache.has(etaKey(opts.addressId, id)))
    .slice(0, MAX_ETA_LOOKUPS);
  await Promise.all(toCheck.map(([id, nm]) => lookupEta(opts.addressId, id, nm)));

  const dishes: SlotDish[] = items.map((i) => {
    const eta = etaCache.get(etaKey(opts.addressId, i.restaurantId)) ?? null;
    return { ...i, etaMinutes: eta, slotEligible: eta == null ? null : eta <= opts.maxEtaMinutes };
  });
  dishes.sort(
    (a, b) =>
      Number(b.slotEligible === true) - Number(a.slotEligible === true) ||
      Number(a.needsCustomisation) - Number(b.needsCustomisation) ||
      (b.rating ?? 0) - (a.rating ?? 0),
  );
  return { ok: true, dishes, found: items.length };
}

/** Can go straight into the cart and make the slot. */
export const addable = (d: SlotDish) => d.slotEligible === true && !d.needsCustomisation;
