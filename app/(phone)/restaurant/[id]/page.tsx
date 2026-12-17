"use client";

import { use, useEffect, useMemo, useState } from "react";
import Icon, { Star } from "@/components/ui/Icon";
import { CartBar, FoodImage, Rating, Screen, Sheet, Skeleton, TopBar, VegMark, rs, useToast } from "@/components/ui/bits";
import { readQuery } from "@/components/usePoll";
import type { RestaurantMenu, MenuDish } from "@/lib/restaurants";
import type { CartView } from "@/lib/swiggy/normalize";
import type { SlotView } from "@/lib/store";

/** S3: a restaurant's menu (get_restaurant_menu), with ADD buttons that write the real Swiggy cart. */
export default function RestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { toast, toastNode } = useToast();
  const [menu, setMenu] = useState<RestaurantMenu | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [slot, setSlot] = useState<SlotView | null>(null);
  const [veg, setVeg] = useState(false);
  const [best, setBest] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [replace, setReplace] = useState<{ dish: MenuDish; qty: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    setFocus(readQuery("dish"));
    fetch(`/api/restaurants/${id}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.menu) setMenu(j.menu);
        else setErr(j.error ?? "Couldn't load the menu.");
      })
      .catch((e) => setErr(String(e)));
    fetch("/api/cart")
      .then((r) => r.json())
      .then((j) => setCart(j.cart ?? null))
      .catch(() => {});
    fetch("/api/slots")
      .then((r) => r.json())
      .then((j) => setSlot(j.slot ?? null))
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!menu || !focus) return;
    const t = setTimeout(() => document.getElementById(`dish-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
    return () => clearTimeout(t);
  }, [menu, focus]);

  const qtyOf = (d: MenuDish) =>
    cart && cart.restaurantId === d.restaurantId ? (cart.items.find((i) => i.menuItemId === d.menuItemId)?.quantity ?? 0) : 0;

  async function setQty(d: MenuDish, quantity: number, replaceCart = false) {
    if (d.needsCustomisation) {
      toast("This dish needs a size choice. Try Drop Buddy for it.");
      return;
    }
    setBusy(d.menuItemId);
    try {
      const r = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: d.restaurantId, restaurantName: d.restaurantName, menuItemId: d.menuItemId, quantity, replace: replaceCart }),
      });
      const j = await r.json();
      if (j.needsReplace) setReplace({ dish: d, qty: quantity });
      else if (j.cart !== undefined) setCart(j.cart);
      else if (j.error) toast(j.error);
    } finally {
      setBusy(null);
    }
  }

  const sections = useMemo(
    () =>
      (menu?.sections ?? [])
        .map((s) => ({ ...s, dishes: s.dishes.filter((d) => (!veg || d.isVeg !== false) && (!best || d.isBestseller)) }))
        .filter((s) => s.dishes.length),
    [menu, veg, best],
  );

  const r = menu?.restaurant;
  const cartCount = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;
  const slotOpen = slot?.status === "open";

  return (
    <Screen
      header={
        <TopBar
          right={
            <button className="icon-btn" aria-label="Search menu" onClick={() => toast("Menu search isn't part of this prototype")}>
              <Icon name="search" size={22} />
            </button>
          }
        />
      }
      footer={
        cartCount > 0 ? (
          <CartBar
            count={cartCount}
            total={cart?.itemTotal ?? null}
            sub={cart?.restaurantName && cart.restaurantId !== id ? `From ${cart.restaurantName}` : slotOpen ? `Hostel Drop ${slot!.label} · ${slot!.feeIfYouJoin === 0 ? "FREE" : rs(slot!.feeIfYouJoin)} delivery` : undefined}
            href={`/cart${slot ? `?slot=${slot.id}` : ""}`}
          />
        ) : null
      }
    >
      {!menu && !err && (
        <div style={{ padding: 16, display: "grid", gap: 14 }}>
          <Skeleton h={150} r={22} />
          <Skeleton h={120} />
          <Skeleton h={120} />
        </div>
      )}
      {err && (
        <div className="err-box">
          {err} {/sign in/i.test(err) && <a href="/dev">Connect Swiggy</a>}
        </div>
      )}

      {r && (
        <>
          <div className="rest-head">
            <h1>{r.name}</h1>
            <div className="rh-meta">
              <Rating value={r.rating} count={r.totalRatings} />
              {r.costForTwo && (
                <>
                  <span className="dot-sep">•</span>
                  {r.costForTwo}
                </>
              )}
            </div>
            {r.cuisines.length > 0 && <div className="rh-cuis">{r.cuisines.slice(0, 3).join(", ")}</div>}
            <div className="rh-line">
              <Icon name="pin" size={15} style={{ color: "var(--muted)" }} />
              <span>
                Outlet <b>{r.area ?? "nearby"}</b>
              </span>
            </div>
            <div className="rh-line">
              <Icon name="clock" size={15} style={{ color: "var(--muted)" }} />
              <b>{r.slaText ?? (r.etaMinutes != null ? `${r.etaMinutes} mins` : "Delivery time unknown")}</b>
              {r.open ? "" : " · closed now"}
            </div>
            {slotOpen && (
              <div className={`rh-drop ${r.makesSlot ? "" : "no"}`}>
                <Icon name="building" size={18} />
                {r.makesSlot ? (
                  <span>
                    Cooks to the <b>{slot!.label} Drop</b> · {slot!.feeIfYouJoin === 0 ? "FREE" : rs(slot!.feeIfYouJoin)} delivery to {slot!.hostelNames.join(" & ")}
                  </span>
                ) : (
                  <span>Too far for tonight&apos;s Drop. Instant delivery only.</span>
                )}
              </div>
            )}
          </div>

          <div className="menu-tools">
            <button className={`chip ${veg ? "on" : ""}`} onClick={() => setVeg((v) => !v)}>
              <span className="veg" style={veg ? { borderColor: "#fff" } : undefined} /> Veg
            </button>
            <button className={`chip ${best ? "on" : ""}`} onClick={() => setBest((v) => !v)}>
              <Icon name="flame" size={14} /> Bestseller
            </button>
          </div>

          {sections.map((s) => (
            <div key={s.title} className="menu-sec">
              <h3>
                {s.title} <small>{s.dishes.length}</small>
              </h3>
              {s.dishes.map((d) => {
                const q = qtyOf(d);
                const img = d.imageUrl ?? null;
                return (
                  <div
                    key={d.menuItemId}
                    id={`dish-${d.menuItemId}`}
                    className="dish-row"
                    style={focus === d.menuItemId ? { background: "#fffaf5" } : undefined}
                  >
                    <div className="dr-text">
                      <div className="dr-flags">
                        <VegMark veg={d.isVeg} />
                        {d.isBestseller && (
                          <span className="bestseller">
                            <Icon name="flame" size={13} /> Bestseller
                          </span>
                        )}
                      </div>
                      <h4>{d.name}</h4>
                      <div className="dr-price">{rs(d.price)}</div>
                      {d.rating ? (
                        <div className="dr-rating">
                          <Star size={11} /> {d.rating}
                        </div>
                      ) : null}
                      {d.description && <div className="dr-desc">{d.description}</div>}
                    </div>
                    <div className="dr-media">
                      <FoodImage imageUrl={img} name={d.name} hint={s.title} className="dr-img" />
                      <div className="dr-add">
                        {q > 0 ? (
                          <div className={`stepper ${busy === d.menuItemId ? "busy" : ""}`}>
                            <button aria-label="Remove one" onClick={() => setQty(d, q - 1)} disabled={!!busy}>
                              <Icon name="minus" size={16} stroke={3} />
                            </button>
                            {q}
                            <button aria-label="Add one" onClick={() => setQty(d, q + 1)} disabled={!!busy}>
                              <Icon name="plus" size={16} stroke={3} />
                            </button>
                          </div>
                        ) : (
                          <button className="add-btn" onClick={() => setQty(d, 1)} disabled={!!busy || !d.inStock}>
                            {busy === d.menuItemId ? "…" : d.inStock ? "ADD" : "SOLD OUT"}
                            {d.needsCustomisation && <sup>+</sup>}
                          </button>
                        )}
                      </div>
                      {d.needsCustomisation && <div className="dr-custom">Customisable</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="footnote">Menu from Swiggy · get_restaurant_menu</div>
        </>
      )}

      <Sheet open={!!replace} onClose={() => setReplace(null)}>
        <h3 style={{ fontSize: 18, fontWeight: 800 }}>Replace cart item?</h3>
        <p style={{ color: "var(--muted)", marginTop: 6, fontSize: 14 }}>
          Your cart has dishes from {cart?.restaurantName ?? "another restaurant"}. Discard them and add dishes from {r?.name}?
        </p>
        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <button className="btn ghost" style={{ flex: 1 }} onClick={() => setReplace(null)}>
            No
          </button>
          <button
            className="btn green"
            style={{ flex: 1 }}
            onClick={async () => {
              const x = replace!;
              setReplace(null);
              await setQty(x.dish, x.qty, true);
            }}
          >
            Replace
          </button>
        </div>
      </Sheet>
      {toastNode}
    </Screen>
  );
}
