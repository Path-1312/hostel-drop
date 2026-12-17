import { NextResponse } from "next/server";
import { nearbyRestaurants } from "@/lib/restaurants";
import { hostelAddressId } from "@/lib/swiggy/address";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Restaurants near the hostel (search_restaurants). ?scope=drop keeps only those that make the slot. */
export async function GET(req: Request) {
  const scope = new URL(req.url).searchParams.get("scope");
  try {
    const r = await nearbyRestaurants(await hostelAddressId());
    const list = scope === "drop" ? r.restaurants.filter((x) => x.makesSlot) : r.restaurants;
    return NextResponse.json({ restaurants: list, total: r.restaurants.length, error: list.length ? undefined : r.error });
  } catch (e) {
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { restaurants: [], needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}
