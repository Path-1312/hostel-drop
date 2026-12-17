import { NextResponse } from "next/server";
import { readCart } from "@/lib/agent/coupons";
import { hostelAddressId } from "@/lib/swiggy/address";
import { callTool } from "@/lib/swiggy/mcp";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(e: unknown) {
  const needsLogin = e instanceof SwiggyAuthError;
  return NextResponse.json(
    { needsLogin, error: e instanceof Error ? e.message : String(e) },
    { status: needsLogin ? 401 : 502 },
  );
}

/** The student's real Swiggy cart (get_food_cart). */
export async function GET() {
  try {
    return NextResponse.json({ cart: await readCart(await hostelAddressId()) });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Set one dish's quantity (S3 ADD / + / −). Sends the whole desired cart for the
 * restaurant to update_food_cart, then re-reads it with get_food_cart (as the docs say).
 * POST { restaurantId, restaurantName, menuItemId, quantity, replace? }
 * A different restaurant's cart is only replaced with replace: true (Swiggy's own rule).
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as {
    restaurantId?: string;
    restaurantName?: string;
    menuItemId?: string;
    quantity?: number;
    replace?: boolean;
  };
  if (!b.restaurantId || !b.menuItemId) {
    return NextResponse.json({ error: "restaurantId and menuItemId are required" }, { status: 400 });
  }
  try {
    const addressId = await hostelAddressId();
    const current = await readCart(addressId);
    const other = !!current?.items.length && !!current.restaurantId && current.restaurantId !== b.restaurantId;
    if (other && !b.replace) {
      return NextResponse.json({ needsReplace: true, cart: current });
    }
    const lines = new Map<string, number>();
    if (current && !other) for (const i of current.items) if (i.menuItemId) lines.set(i.menuItemId, i.quantity);
    const qty = Math.max(0, Math.min(10, Math.round(Number(b.quantity ?? 1))));
    if (qty === 0) lines.delete(b.menuItemId);
    else lines.set(b.menuItemId, qty);

    if (!lines.size) {
      const r = await callTool("flush_food_cart", { addressId });
      if (!r.ok) return NextResponse.json({ error: r.error ?? "Couldn't empty the cart" }, { status: 502 });
    } else {
      const r = await callTool("update_food_cart", {
        restaurantId: b.restaurantId,
        restaurantName: b.restaurantName,
        addressId,
        cartItems: [...lines.entries()].map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
      });
      if (!r.ok) return NextResponse.json({ error: r.error ?? "Couldn't update the cart" }, { status: 502 });
    }
    return NextResponse.json({ cart: await readCart(addressId) });
  } catch (e) {
    return fail(e);
  }
}
