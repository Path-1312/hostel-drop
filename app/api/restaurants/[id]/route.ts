import { NextResponse } from "next/server";
import { restaurantMenu } from "@/lib/restaurants";
import { hostelAddressId } from "@/lib/swiggy/address";
import { SwiggyAuthError } from "@/lib/swiggy/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S3: one restaurant's menu (get_restaurant_menu). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const r = await restaurantMenu(await hostelAddressId(), id);
    return NextResponse.json(r, { status: r.menu ? 200 : 502 });
  } catch (e) {
    const needsLogin = e instanceof SwiggyAuthError;
    return NextResponse.json(
      { menu: null, needsLogin, error: e instanceof Error ? e.message : String(e) },
      { status: needsLogin ? 401 : 502 },
    );
  }
}
