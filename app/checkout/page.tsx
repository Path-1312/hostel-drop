"use client";

import { useEffect, useState } from "react";
import FeeMeter from "@/components/FeeMeter";
import TraceDock from "@/components/TraceDock";
import { usePoll, readQuery, refreshAll } from "@/components/usePoll";
import type { SlotView } from "@/lib/store";
import type { CartView } from "@/lib/swiggy/normalize";
import type { Comparison } from "@/lib/checkout";

type Checkout = {
  slot: SlotView;
  cart: CartView | null;
  comparison: Comparison | null;
  payment: { methods: string[]; error?: string; source?: string };
  error?: string;
  needsLogin?: boolean;
};

const rs = (n: number | null | undefined) => (n == null ? "—" : `Rs ${Math.round(n * 100) / 100}`);

export default function CheckoutPage() {
  const [slotId, setSlotId] = useState<string | null>(null);
  const [data, setData] = useState<Checkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<{ before: number; after: SlotView; orderId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setSlotId(readQuery("slot") || "dinner-2045"), []);

  // live meter (no MCP calls): classmates keep joining while you decide
  const { data: live } = usePoll<{ slot: SlotView }>(slotId ? `/api/slots?id=${slotId}` : null, 2000);

  async function load() {
    if (!slotId) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/checkout?slot=${slotId}`, { cache: "no-store" });
      setData(await r.json());
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotId]);

  async function findCoupon() {
    setBusy(true);
    setCouponMsg("Checking coupons…");
    try {
      const j = await (await fetch("/api/checkout/coupon", { method: "POST" })).json();
      setCouponMsg(j.applied ? `${j.applied} applied: Rs ${j.discount} off` : j.reason);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (!slotId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/slots/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error ?? "Couldn't join");
        return;
      }
      setJoined({ before: j.ordersBefore, after: j.slot, orderId: j.orderId });
      refreshAll();
      setTimeout(() => (window.location.href = `/status?id=${j.orderId}`), 2600);
    } finally {
      setBusy(false);
    }
  }

  const slot = joined?.after ?? live?.slot ?? data?.slot;
  const cart = data?.cart;
  const c = data?.comparison;
  // the drop fee you'd pay right now, from the live meter
  const feeIfJoin = slot ? slot.feeIfYouJoin : c?.drop.delivery ?? 30;
  const dropTotal = c ? Math.max(0, c.itemTotal + c.taxes - c.coupon) + feeIfJoin : null;
  const saving = c ? Math.max(0, (c.alone.delivery ?? 30) - feeIfJoin) : null;

  return (
    <>
      <main className="page checkout">
        <header className="row between">
          <a href="/buddy" className="small">‹ Drop Buddy</a>
          <h1>Review &amp; join</h1>
          <a href="/" className="small muted">Home</a>
        </header>

        {slot && (
          <section className="card">
            <div className="row between" style={{ marginBottom: 8 }}>
              <h2>{slot.label} Drop</h2>
              <span className="small">
                {slot.status === "open" ? (
                  <>closes {slot.cutoffLabel} · <b>{slot.minutesToCutoff} min</b></>
                ) : (
                  <b style={{ color: "var(--red)" }}>closed</b>
                )}
              </span>
            </div>
            <FeeMeter slot={slot} highlight={!!joined} />
          </section>
        )}

        {joined && (
          <div className="banner success" role="status">
            <span>🎉</span>
            <p>
              You&apos;re in! {joined.before} → {joined.after.ordersInSlot} orders.
              {joined.after.fee === 0 ? " Delivery is now FREE for everyone in the drop." : ` Delivery Rs ${joined.after.fee}.`}
            </p>
          </div>
        )}

        {loading && !data && <p className="muted small">Reading your Swiggy cart…</p>}
        {data?.error && (
          <p className="small" style={{ color: "var(--red)" }}>
            {data.error} {data.needsLogin && <a href="/dev">Connect Swiggy</a>}
          </p>
        )}

        {data && !data.error && (!cart || cart.items.length === 0) && !joined && (
          <section className="card">
            <h3>Your Swiggy cart is empty</h3>
            <p className="muted small" style={{ margin: "6px 0 10px" }}>Pick something that makes the drop first.</p>
            <a className="btn" href="/buddy">Ask Drop Buddy ›</a>
          </section>
        )}

        {cart && cart.items.length > 0 && c && (
          <>
            <section className="card">
              <div className="row between">
                <h3>{cart.restaurantName ?? "Your cart"}</h3>
                {cart.simulated ? <span className="pill sim">demo cart</span> : <span className="pill ok">Swiggy cart</span>}
              </div>
              {cart.items.map((i) => (
                <div key={i.menuItemId} className="row between small" style={{ marginTop: 6 }}>
                  <span>{i.quantity} × {i.name}</span>
                  <span>{rs(i.total)}</span>
                </div>
              ))}
              <hr />
              <div className="row between small"><span>Item total</span><span>{rs(c.itemTotal)}</span></div>
              <div className="row between small"><span>Taxes &amp; charges</span><span>{rs(c.taxes)}</span></div>
              {c.coupon > 0 ? (
                <div className="row between small" style={{ color: "var(--green)" }}>
                  <span>Coupon {cart.couponCode}</span>
                  <span>− {rs(c.coupon)}</span>
                </div>
              ) : (
                <div className="row between small" style={{ marginTop: 4 }}>
                  <span className="muted">{couponMsg ?? "No coupon applied"}</span>
                  {!joined && (
                    <button className="btn ghost small-btn" disabled={busy} onClick={findCoupon}>Find best coupon</button>
                  )}
                </div>
              )}
            </section>

            <section className="compare">
              <div className="col alone">
                <p className="muted small">Order alone now</p>
                <p className="small">Delivery <b>{c.alone.delivery != null ? rs(c.alone.delivery) : c.alone.deliveryLabel}</b></p>
                <p className="total">{c.alone.total != null ? rs(c.alone.total) : "—"}</p>
                <p className="tiny muted">{c.alone.estimated ? "delivery estimated" : "from your Swiggy cart"} · arrives when it arrives</p>
              </div>
              <div className="col drop">
                <p className="small"><b>{slot?.label} Drop</b></p>
                <p className="small">Delivery <b>{feeIfJoin === 0 ? "FREE" : rs(feeIfJoin)}</b></p>
                <p className="total">{rs(dropTotal)}</p>
                <p className="tiny muted">at your hostel entrance ~{slot?.label}</p>
              </div>
            </section>
            {saving != null && saving > 0 && (
              <p className="save-line">
                Save <b>{rs(saving)}</b> on delivery{c.savingEstimated ? " (est.)" : ""} by joining the drop
              </p>
            )}

            <section className="card">
              <p className="small">
                <b>Pay with</b>{" "}
                {data?.payment.methods.length ? (
                  data.payment.methods.join(" · ")
                ) : (
                  <span className="muted">{data?.payment.error ? "options not available offline" : "options appear when Swiggy returns them"}</span>
                )}
              </p>
              <p className="tiny muted" style={{ marginTop: 4 }}>
                From Swiggy get_payment_options, shown only. Dry run: joining saves your order for the drop and empties your
                Swiggy cart; no Swiggy order is placed and nothing is charged.
              </p>
            </section>

            {error && <p className="small" style={{ color: "var(--red)" }}>{error}</p>}

            {!joined && (
              <button className="btn join-btn" disabled={busy || slot?.status !== "open"} onClick={join}>
                {slot?.status === "open" ? `Join the ${slot.label} Drop · ${rs(dropTotal)}` : "This drop has closed"}
              </button>
            )}
          </>
        )}
      </main>
      <TraceDock />
    </>
  );
}
