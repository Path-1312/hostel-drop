/**
 * Restaurants and menus from Swiggy Food MCP, in the shapes the app screens use.
 *   search_restaurants  -> the Drop's kitchen list (S2) and "near you" (S0)
 *   get_restaurant_menu -> the restaurant page (S3)
 * Field names follow mcp.swiggy.com/builders/docs/reference/food/*.
 * The recorder (scripts/record-fixtures.ts) calls these same functions, so demo mode
 * replays exactly the calls the screens make.
 */
import { callTool } from "./swiggy/mcp";
import { toMenuItem, type MenuItem } from "./swiggy/normalize";
import { etaCache, etaKey } from "./agent/dishes";

/** Cuisine searches that build the Drop kitchen list (one search_restaurants call each). */
export const RESTAURANT_QUERIES = ["thali", "biryani", "north indian", "south indian", "healthy", "rolls"];
export const SLOT_MAX_ETA = 45;
const MENU_PAGE_SIZE = 8; // documented maximum
const TTL_MS = 10 * 60 * 1000;

export interface Restaurant {
  id: string;
  name: string;
  cuisines: string[];
  rating: number | null;
  totalRatings: string | null;
  costForTwo: string | null;
  area: string | null;
  distanceKm: number | null;
  etaMinutes: number | null;
  etaRange: string | null;
  veg: boolean;
  offer: string | null;
  imageUrl: string | null;
  open: boolean;
  /** open and delivers within the Drop window */
  makesSlot: boolean;
}

export function toRestaurant(raw: any): Restaurant | null {
  if (!raw || raw.id == null || !raw.name) return null;
  const eta = typeof raw.deliveryTimeMinutes === "number" ? raw.deliveryTimeMinutes : null;
  const status = typeof raw.availabilityStatus === "string" ? raw.availabilityStatus.toUpperCase() : "OPEN";
  const open = status === "OPEN";
  const rating = typeof raw.avgRating === "number" ? raw.avgRating : Number(raw.avgRating) || null;
  return {
    id: String(raw.id),
    name: String(raw.name),
    cuisines: Array.isArray(raw.cuisines) ? raw.cuisines.map(String) : [],
    rating,
    totalRatings: raw.totalRatings ? String(raw.totalRatings) : null,
    costForTwo: raw.costForTwo ? String(raw.costForTwo) : null,
    area: raw.areaName ? String(raw.areaName) : null,
    distanceKm: typeof raw.distanceKm === "number" ? raw.distanceKm : null,
    etaMinutes: eta,
    etaRange: raw.deliveryTimeRange ? String(raw.deliveryTimeRange) : null,
    veg: raw.veg === true,
    offer: raw.offer ? String(raw.offer) : null,
    imageUrl: typeof raw.imageUrl === "string" && raw.imageUrl ? raw.imageUrl : null,
    open,
    makesSlot: open && eta != null && eta <= SLOT_MAX_ETA,
  };
}

type Cache<T> = Map<string, { at: number; value: T }>;
const g = globalThis as unknown as { __hdRest?: Cache<Restaurant[]>; __hdMenu?: Cache<RestaurantMenu> };
const restCache = () => (g.__hdRest ??= new Map());
const menuCache = () => (g.__hdMenu ??= new Map());

export function clearRestaurantCache() {
  restCache().clear();
  menuCache().clear();
}

/** Every restaurant the cuisine searches found near the hostel, deduped, best first. */
export async function nearbyRestaurants(addressId: string): Promise<{ restaurants: Restaurant[]; error?: string }> {
  const hit = restCache().get(addressId);
  if (hit && Date.now() - hit.at < TTL_MS) return { restaurants: hit.value };

  const byId = new Map<string, Restaurant & { hits: number }>();
  const errors: string[] = [];
  // two at a time: gentle on the live server, still quick
  for (let i = 0; i < RESTAURANT_QUERIES.length; i += 2) {
    const batch = RESTAURANT_QUERIES.slice(i, i + 2);
    const results = await Promise.all(batch.map((query) => callTool("search_restaurants", { query, addressId })));
    for (const r of results) {
      if (!r.ok) {
        errors.push(r.error ?? "search_restaurants failed");
        continue;
      }
      for (const raw of r.data?.restaurants ?? []) {
        const rest = toRestaurant(raw);
        if (!rest) continue;
        if (rest.etaMinutes != null) etaCache.set(etaKey(addressId, rest.id), rest.etaMinutes);
        const prev = byId.get(rest.id);
        if (prev) prev.hits++;
        else byId.set(rest.id, { ...rest, hits: 1 });
      }
    }
  }
  const restaurants = [...byId.values()]
    .sort(
      (a, b) =>
        Number(b.makesSlot) - Number(a.makesSlot) ||
        (b.rating ?? 0) * 10 + b.hits - ((a.rating ?? 0) * 10 + a.hits) ||
        (a.etaMinutes ?? 99) - (b.etaMinutes ?? 99),
    )
    .map(({ hits: _h, ...r }) => r);
  if (restaurants.length) restCache().set(addressId, { at: Date.now(), value: restaurants });
  return { restaurants, error: restaurants.length ? undefined : errors[0] ?? "No restaurants found near the hostel." };
}

/** Restaurants that can cook to the Drop: open and delivering within the slot window. */
export async function dropRestaurants(addressId: string) {
  const r = await nearbyRestaurants(addressId);
  return { restaurants: r.restaurants.filter((x) => x.makesSlot), error: r.error };
}

// ---------- menu ----------

export interface MenuDish extends MenuItem {
  categoryTitle: string;
}

export interface RestaurantMenu {
  restaurant: {
    id: string;
    name: string;
    area: string | null;
    cuisines: string[];
    rating: number | null;
    ratingText: string | null;
    totalRatings: string | null;
    costForTwo: string | null;
    etaMinutes: number | null;
    slaText: string | null;
    open: boolean;
    imageUrl: string | null;
    makesSlot: boolean;
  };
  sections: { title: string; dishes: MenuDish[] }[];
  totalDishes: number;
}

export async function restaurantMenu(
  addressId: string,
  restaurantId: string,
): Promise<{ menu: RestaurantMenu | null; error?: string }> {
  const key = `${addressId}:${restaurantId}`;
  const hit = menuCache().get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { menu: hit.value };

  const r = await callTool("get_restaurant_menu", { restaurantId, addressId, pageSize: MENU_PAGE_SIZE });
  if (!r.ok) return { menu: null, error: r.error ?? "Couldn't load the menu." };
  const d = r.data ?? {};
  const rest = d.restaurant ?? {};
  const name = String(rest.name ?? "Restaurant");

  const toDish = (raw: any, categoryTitle: string): MenuDish | null => {
    const it = toMenuItem({ restaurant_id: restaurantId, restaurant_name: name, ...raw });
    return it ? { ...it, categoryTitle } : null;
  };
  const sections: RestaurantMenu["sections"] = [];
  for (const cat of d.categories ?? []) {
    const title = String(cat?.title ?? "Menu");
    if (Array.isArray(cat?.subcategories)) {
      for (const sub of cat.subcategories) {
        const subTitle = `${title} · ${String(sub?.title ?? "")}`.replace(/ · $/, "");
        const dishes = (sub?.items ?? []).map((x: any) => toDish(x, subTitle)).filter(Boolean) as MenuDish[];
        if (dishes.length) sections.push({ title: subTitle, dishes });
      }
    } else {
      const dishes = (cat?.items ?? []).map((x: any) => toDish(x, title)).filter(Boolean) as MenuDish[];
      if (dishes.length) sections.push({ title, dishes });
    }
  }

  const eta =
    typeof rest.deliveryTime === "number" ? rest.deliveryTime : (etaCache.get(etaKey(addressId, restaurantId)) ?? null);
  const open = rest.isOpen !== false;
  const rating = typeof rest.avgRating === "number" ? rest.avgRating : Number(rest.avgRating) || null;
  const menu: RestaurantMenu = {
    restaurant: {
      id: restaurantId,
      name,
      area: rest.areaName ?? null,
      cuisines: Array.isArray(rest.cuisines) ? rest.cuisines.map(String) : [],
      rating,
      ratingText: rest.avgRatingString ?? (rating ? rating.toFixed(1) : null),
      totalRatings: rest.totalRatingsString ?? null,
      costForTwo: rest.costForTwoMessage ?? null,
      etaMinutes: eta,
      slaText: rest.slaString ?? null,
      open,
      imageUrl: typeof rest.imageUrl === "string" && rest.imageUrl ? rest.imageUrl : null,
      makesSlot: open && eta != null && eta <= SLOT_MAX_ETA,
    },
    sections,
    totalDishes: sections.reduce((a, s) => a + s.dishes.length, 0),
  };
  menuCache().set(key, { at: Date.now(), value: menu });
  return { menu };
}
