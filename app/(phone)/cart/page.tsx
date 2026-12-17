"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { FillMeter, FoodImage, Screen, Skeleton, TopBar, VegMark, rs, useToast } from "@/components/ui/bits";
import { readQuery, refreshAll } from "@/components/usePoll";
import { useMe } from "@/components/stage/me";
import type { SlotView } from "@/lib/store";
import type { CartView } from "@/lib/swiggy/normalize";
import type { Comparison } from "@/lib/checkout";

type Checkout = {
  slot: SlotView;
  cart: CartView | null;
  comparison: Comparison | null;
  payment: { methods: string[]; error?: string };
  error?: string;
  needsLogin?: boolean;
};

/**
 * S5: Swiggy cart with a delivery choice. Instant (Swiggy's own fee, from the real cart) or
 * Hostel Drop (the fill-meter fee). Joining the Drop is a dry run: no order is placed.
 */
export default function CartPage() {
  const router = useRouter();
  const { me } = useMe();
  const { toast, toastNode } = useToast();
  const [slotId, setSlotId] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotView[]>([]);
  const [data, setData] = useState<Checkout | null>(null);
  const [mode, setMode] = useState<"drop" | "instant">("drop");
  const [dropKitchens, setDropKitchens] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const load = useCallback(async (sid: string | null) => {
    const r = await fetch(`/api/checkout${sid ? `?slot=${sid}` : ""}`, { cache: "no-store" });
    setData(await r.json());
  }, []);

  useEffect(() => {
    const q = readQuery("slot");
    setSlotId(q);
    fetch("/api/slots")
      .then((r) => r.json())
      .then((j) => {
        setSlots((j.slots ?? []).filter((s: SlotView) => s.status === "open"));
        if (!q && j.slot) setSlotId(j.slot.id);
      });
    fetch("/api/restaurants?scope=drop")
      .then((r) => r.json())
      .then((j) => setDropKitchens(new Set((j.restaurants ?? []).map((x: { id: string }) => x.id))))
      .catch(() => setDropKitchens(new Set()));
  }, []);

  useEffect(() => {
    if (slotId) load(slotId);
  }, [slotId, load]);

  // keep the fill meter live while the student decides; if the slot closes, move to the next open Drop
  useEffect(() => {
    if (!slotId) return;
    const t = setInterval(() => {
      fetch("/api/slots", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          const all: SlotView[] = j.slots ?? [];
          setSlots(all.filter((s) => s.status === "open"));
          const mine = all.find((s) => s.id === slotId);
          if (mine && mine.status !== "open" && j.slot && j.slot.id !== slotId) setSlotId(j.slot.id);
          else if (mine) setData((d) => (d ? { ...d, slot: mine } : d));
        });
    }, 2000);
    return () => clearInterval(t);
  }, [slotId]);

  async function setQty(menuItemId: string, quantity: number) {
    const c = data?.cart;
    if (!c?.restaurantId) return;
    setBusy(menuItemId);
    try {
      await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: c.restaurantId, restaurantName: c.restaurantName, menuItemId, quantity }),
      });
      await load(slotId);
    } finally {
      setBusy(null);
    }
  }

  async function coupon() {
    setBusy("coupon");
    try {
      const r = await (await fetch("/api/checkout/coupon", { method: "POST" })).json();
      if (r.applied) toast(`${r.applied} applied: you save ${rs(r.discount)}`);
      else toast(r.reason ?? "No coupon applies right now");
      await load(slotId);
    } finally {
      setBusy(null);
    }
  }

  async function join() {
    if (!data?.slot) return;
    setJoining(true);
    try {
      const r = await fetch("/api/slots/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: data.slot.id }),
      });
      const j = await r.json();
      if (!r.ok) {
        toast(j.error ?? "Couldn't join the Drop");
        return;
      }
      refreshAll();
      router.push(`/order/${j.orderId}?joined=1`);
    } finally {
      setJoining(false);
    }
  }

  const cart = data?.cart;
  const cmp = data?.comparison;
  const slot = data?.slot;
  const inDrop = !!cart?.restaurantId && (dropKitchens ? dropKitchens.has(cart.restaurantId) : true);
  const dropOk = !!slot && slot.status === "open" && inDrop;
  const useDrop = mode === "drop" && dropOk;
  const count = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;
  const dropFee = slot?.feeIfYouJoin ?? 0;
  const aloneFee = cmp?.alone.delivery ?? null;
  const total = cmp ? (useDrop ? cmp.drop.total : (cmp.alone.total ?? cmp.drop.total - dropFee + (aloneFee ?? 30))) : null;
  const saving = cmp ? Math.max(0, (aloneFee ?? 30) - dropFee) : 0;

  if (data && (!cart || !cart.items.length)) {
    return (
      <Screen header={<TopBar title="Cart" />}>
        <div className="center-msg">
          <Icon name="cart" size={44} stroke={1.5} style={{ color: "var(--muted-2)", margin: "0 auto 12px" }} />
          <h3>Your cart is empty</h3>
          <p>{data.error ?? "Add something from a Drop kitchen or ask Drop Buddy."}</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 18 }}>
            <Link href="/drop" className="btn sm">
              Drop kitchens
            </Link>
            <Link href="/buddy" className="btn sm soft">
              Ask Drop Buddy
            </Link>
          </div>
        </div>
      </Screen>
    );
  }

  return (
    <Screen
      sunken
      header={<TopBar shadow title={cart?.restaurantName ?? "Cart"} sub={`${count} item${count === 1 ? "" : "s"} · deliver to ${me?.hostel.name ?? "your hostel"}`} />}
      footer={
        <div className="pay-bar">
          <div className="pb-pay">
            PAY USING
            <b>
              {data?.payment.methods[0] ?? "UPI"} <Icon name="down" size={14} stroke={2.6} />
            </b>
          </div>
          {useDrop ? (
            <button className="btn" disabled={!cmp || joining} onClick={join}>
              <span>
                {rs(total)}
                <small>TOTAL</small>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {joining ? "Joining…" : `Join ${slot?.label} Drop`} <Icon name="right" size={18} stroke={2.6} />
              </span>
            </button>
          ) : (
            <button className="btn green" disabled={!cmp} onClick={() => toast("Instant delivery works as it does today. This prototype demos Hostel Drop.")}>
              <span>
                {rs(total)}
                <small>TOTAL</small>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                Place order <Icon name="right" size={18} stroke={2.6} />
              </span>
            </button>
          )}
        </div>
      }
    >
      {!data && (
        <div style={{ padding: 12, display: "grid", gap: 12 }}>
          <Skeleton h={150} r={18} />
          <Skeleton h={220} r={18} />
          <Skeleton h={160} r={18} />
        </div>
      )}

      {data && cart && cmp && (
        <>
          {useDrop && saving > 0 && (
            <div className="savings-strip">
              <Icon name="gift" size={18} /> You save {rs(saving)} on delivery with Hostel Drop
            </div>
          )}

          <div className="cart-card">
            <div className="cart-rest">
              <FoodImage name={cart.items[0]?.name} hint={cart.restaurantName} />
              <div>
                <b>{cart.restaurantName}</b>
                <p>{useDrop ? `Cooks to the ${slot?.label} Drop` : "Instant delivery"}</p>
              </div>
            </div>
            <div className="hr" />
            {cart.items.map((i) => (
              <div key={i.menuItemId} className="cart-item">
                <div className="ci-name">
                  <VegMark veg={i.isVeg} />
                  {i.name}
                </div>
                <div className={`stepper ${busy === i.menuItemId ? "busy" : ""}`}>
                  <button aria-label="Remove one" onClick={() => setQty(i.menuItemId, i.quantity - 1)} disabled={!!busy}>
                    <Icon name="minus" size={14} stroke={3} />
                  </button>
                  {i.quantity}
                  <button aria-label="Add one" onClick={() => setQty(i.menuItemId, i.quantity + 1)} disabled={!!busy}>
                    <Icon name="plus" size={14} stroke={3} />
                  </button>
                </div>
                <div className="ci-price">{rs(i.total)}</div>
              </div>
            ))}
            {cart.restaurantId && (
              <Link href={`/restaurant/${cart.restaurantId}`} className="link" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4 }}>
                <Icon name="plus" size={14} stroke={2.6} /> Add more items
              </Link>
            )}
          </div>

          {/* Delivery choice */}
          <div className="cart-card">
            <h3>Delivery</h3>
            <button className={`mode ${useDrop ? "sel" : ""}`} onClick={() => (dropOk ? setMode("drop") : toast(inDrop ? "No Drop is open right now" : "This kitchen is too far for the Drop"))}>
              {dropOk && saving > 0 && <span className="m-save">SAVE {rs(saving)}</span>}
              <span className="m-radio" />
              <span className="m-body">
                <span className="m-title">
                  <Icon name="building" size={17} style={{ color: "var(--orange-deep)" }} /> Hostel Drop · {slot?.label}
                </span>
                <span className="m-sub" style={{ display: "block" }}>
                  {dropOk
                    ? `Arrives with your hostel's Drop · hand-off at ${me?.hostel.dropPoint ?? "your hostel entrance"}`
                    : inDrop
                      ? "No Drop open right now"
                      : "This kitchen is too far to make the Drop"}
                </span>
                {dropOk && slot && (
                  <span className="m-meter" style={{ display: "block" }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 8 }}>
                      {slot.ordersInSlot} joined · you&apos;d be #{slot.ordersInSlot + 1}
                      {slot.ordersInSlot + 1 >= 15 ? " and make it FREE for everyone" : ` · ${Math.max(0, 15 - slot.ordersInSlot - 1)} more for FREE`}
                    </span>
                    <FillMeter orders={slot.ordersInSlot + (useDrop ? 1 : 0)} light />
                  </span>
                )}
                {dropOk && slots.length > 1 && (
                  <span className="m-slots">
                    {slots.map((s) => (
                      <span
                        key={s.id}
                        className={`chip ${s.id === slot?.id ? "on" : ""}`}
                        style={{ padding: "5px 10px", fontSize: 12 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSlotId(s.id);
                        }}
                      >
                        {s.label}
                      </span>
                    ))}
                  </span>
                )}
              </span>
              <span className="m-price">
                {aloneFee != null && <s>{rs(aloneFee)}</s>}
                {dropFee === 0 ? <span className="free">FREE</span> : rs(dropFee)}
              </span>
            </button>
            <button className={`mode ${!useDrop ? "sel" : ""}`} onClick={() => setMode("instant")}>
              <span className="m-radio" />
              <span className="m-body">
                <span className="m-title">
                  <Icon name="bike" size={17} /> Instant delivery
                </span>
                <span className="m-sub" style={{ display: "block" }}>
                  Its own rider, as soon as it&apos;s ready
                </span>
              </span>
              <span className="m-price">{aloneFee != null ? rs(aloneFee) : "₹30–45"}</span>
            </button>
          </div>

          {/* Coupon */}
          <div className="cart-card">
            <div className={`coupon-row ${cart.couponDiscount > 0 ? "applied" : ""}`}>
              <span className="cr-icon">
                <Icon name="tag" size={17} />
              </span>
              <div>
                {cart.couponDiscount > 0 ? (
                  <>
                    <b>{cart.couponCode} applied</b>
                    <p>You save {rs(cart.couponDiscount)} on this order</p>
                  </>
                ) : (
                  <>
                    <b>Apply coupon</b>
                    <p>Find the best offer for this cart</p>
                  </>
                )}
              </div>
              {cart.couponDiscount > 0 ? (
                <Icon name="check" size={20} stroke={3} style={{ color: "var(--green)" }} />
              ) : (
                <button className="link" onClick={coupon} disabled={busy === "coupon"}>
                  {busy === "coupon" ? "Finding…" : "APPLY"}
                </button>
              )}
            </div>
          </div>

          {/* Bill */}
          <div className="cart-card">
            <h3 style={{ marginBottom: 8 }}>Bill details</h3>
            <div className="bill-row">
              <span>Item total</span>
              <span>{rs(cmp.itemTotal)}</span>
            </div>
            <div className="bill-row">
              <span>{useDrop ? `Drop delivery (${slot?.label})` : "Delivery fee"}</span>
              <span>
                {useDrop ? (
                  <>
                    {aloneFee != null && <s>{rs(aloneFee)}</s>}
                    {dropFee === 0 ? <span className="green">FREE</span> : rs(dropFee)}
                  </>
                ) : aloneFee != null ? (
                  rs(aloneFee)
                ) : (
                  "~₹30–45"
                )}
              </span>
            </div>
            {cmp.taxes > 0 && (
              <div className="bill-row muted">
                <span>Taxes &amp; charges</span>
                <span>{rs(cmp.taxes)}</span>
              </div>
            )}
            {cmp.coupon > 0 && (
              <div className="bill-row">
                <span>Coupon {cart.couponCode}</span>
                <span className="green">−{rs(cmp.coupon)}</span>
              </div>
            )}
            <div className="dashed" />
            <div className="bill-total">
              <span>To pay</span>
              <span>{rs(total)}</span>
            </div>
          </div>

          {useDrop && (
            <div className="cart-card" style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 16 }}>
              <Icon name="info" size={18} style={{ color: "var(--muted)", flex: "none", marginTop: 1 }} />
              <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
                Delivery falls for everyone as the Drop fills. If it falls after you join, the difference goes back to your Swiggy Money. Orders close at {slot?.cutoffLabel}.
              </p>
            </div>
          )}
        </>
      )}
      {data?.error && !cart && <div className="err-box">{data.error}</div>}
      {toastNode}
    </Screen>
  );
}
