"use client";

import { useEffect, useRef, useState } from "react";
import Stars from "@/components/Stars";
import TraceDock from "@/components/TraceDock";
import { usePoll, readQuery, refreshAll } from "@/components/usePoll";
import type { DropOrder, SlotView } from "@/lib/store";

type OrderData = {
  order: DropOrder;
  slot: SlotView;
  currentFee: number;
  refund: number;
  total: number;
  saving: { vsAlone: number; aloneFeeEstimated: boolean };
  clock: { label: string; minutes: number };
  dropPoint: string;
  runs: { runs: number; pickedUp: number; orders: number; tripsSaved: number; kitchens: number };
  myRun: { id: string; index: number; riderName: string; pickups: number } | null;
  handedOver: { at: number; by: string } | null;
  error?: string;
};

function headline(d: OrderData) {
  const s = d.slot;
  const n = s.kitchens.length;
  if (d.handedOver) return `Collected at ${fmt(d.handedOver.at)}. Enjoy your dinner!`;
  switch (s.status) {
    case "open":
      return `You're in · ${s.ordersInSlot} orders so far · batching at ${s.cutoffLabel}`;
    case "batched":
      return `Batched: ${s.ordersInSlot} orders from ${n} kitchen${n > 1 ? "s" : ""}`;
    case "cooking":
      return d.runs.pickedUp
        ? `Picked up: ${d.runs.pickedUp} of ${d.runs.runs} runs`
        : `Kitchens are cooking · ${d.runs.runs} rider runs planned`;
    case "picked":
      return `All ${d.runs.runs} runs picked up from ${n} kitchens · heading to campus`;
    case "arriving":
      return s.timeline[4].done ? `Rider is at ${d.dropPoint}: show your OTP` : "Rider at Hostel A, Hostel B next";
    default:
      return "Delivered. Enjoy your dinner!";
  }
}

const PUSH: Record<string, string> = {
  batched: "📦 Drop closed and batched",
  cooking: "👩‍🍳 Kitchens started cooking your drop",
  picked: "🛵 Rider picked up from every kitchen",
  arriving: "📍 Rider reaching the hostels",
  done: "✅ Drop delivered",
};

export default function StatusPage() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => setId(readQuery("id") ?? ""), []);
  const { data, error } = usePoll<OrderData>(id === null ? null : `/api/orders${id ? `?id=${id}` : ""}`, 1000);
  const [push, setPush] = useState<string | null>(null);
  const lastStatus = useRef<string | null>(null);
  const [rated, setRated] = useState<{ food?: number; drop?: number; rider?: number }>({});

  // fake push notifications as in-app banners (brief: skip real push)
  useEffect(() => {
    const st = data?.slot?.status;
    if (!st) return;
    if (lastStatus.current && lastStatus.current !== st && PUSH[st]) {
      setPush(PUSH[st]);
      const t = setTimeout(() => setPush(null), 4000);
      return () => clearTimeout(t);
    }
    lastStatus.current = st;
  }, [data?.slot?.status]);
  useEffect(() => {
    if (data?.slot?.status) lastStatus.current = data.slot.status;
  }, [data?.slot?.status]);

  async function rate(kind: "food" | "drop" | "rider", n: number) {
    if (!data) return;
    setRated((r) => ({ ...r, [kind]: n }));
    await fetch("/api/orders/rate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: data.order.id, [kind]: n }),
    });
  }

  async function nextStage() {
    if (!data) return;
    const next = data.slot.timeline.find((t) => !t.done);
    const target = next ? next.at : data.slot.time + 6;
    await fetch("/api/demo/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set", value: target }),
    });
    refreshAll();
  }

  if (error && !data?.order) {
    return (
      <main className="page">
        <h1>Drop status</h1>
        <p className="muted">{error}</p>
        <a className="btn" href="/">Go to tonight&apos;s drop</a>
      </main>
    );
  }
  if (!data?.order) return <main className="page"><p className="muted">Loading your drop…</p></main>;

  const { order, slot } = data;
  const myHostel = order.hostelId === "A" ? "Hostel A" : "Hostel B";
  const showRating = slot.status === "arriving" || slot.status === "done";
  const r = { ...order.rating, ...rated };

  return (
    <>
      <main className="page status">
        <header className="row between">
          <a href="/" className="small">‹ Home</a>
          <span className="pill sim">Simulated for pilot</span>
        </header>

        {push && <div className="banner push" role="status">{push}</div>}

        <section className="card">
          <h1>{slot.label} Drop · {myHostel}</h1>
          <p className="small" style={{ marginTop: 4 }}>
            {slot.ordersInSlot} orders · delivery <b>{data.currentFee === 0 ? "FREE" : `Rs ${data.currentFee}`}</b>
          </p>
          <p className="status-line">{headline(data)}</p>
          {data.myRun && (
            <a className="small" href={`/rider?slot=${slot.id}&run=${data.myRun.id}`} style={{ display: "block", marginTop: 8 }}>
              🛵 {data.myRun.riderName} · run {data.myRun.index} of {data.runs.runs} · {data.myRun.pickups} kitchen pickups · See the run sheet ›
            </a>
          )}
        </section>

        <section className="card">
          <h3>Timeline</h3>
          <ol className="timeline">
            <li className="done">
              <span className="dot" />
              <span>You joined</span>
              <span className="muted small">{fmt(order.joinedAt)}</span>
            </li>
            {slot.timeline.map((t) => (
              <li key={t.key} className={t.done ? "done" : ""}>
                <span className="dot" />
                <span>
                  {t.label}
                  {t.key === "picked" && ` (${slot.kitchens.length} kitchen${slot.kitchens.length > 1 ? "s" : ""})`}
                  {t.key === "batched" && t.done && ` · ${slot.ordersInSlot} orders`}
                </span>
                <span className="muted small">{t.timeLabel}</span>
              </li>
            ))}
          </ol>
          {slot.status !== "done" && (
            <button className="btn ghost small-btn" style={{ marginTop: 8 }} onClick={nextStage}>
              ⏩ Skip to next stage (demo clock)
            </button>
          )}
        </section>

        <section className={`card otp-card ${data.handedOver ? "used" : ""}`}>
          <p className="muted small">Your pickup OTP</p>
          <p className="otp">{order.otp}</p>
          <p className="small">
            {data.handedOver ? <b style={{ color: "var(--green)" }}>✓ Collected at {fmt(data.handedOver.at)}</b> : <>Show to the rider at <b>{data.dropPoint}</b></>}
          </p>
        </section>

        <section className="card saved">
          <p className="small muted">You saved vs ordering alone</p>
          <p className="big">
            Rs {data.saving.vsAlone} delivery{data.saving.aloneFeeEstimated ? " (est.)" : ""}
          </p>
          <p className="small">Real meal, not fast food · {order.restaurant}</p>
          {data.refund > 0 && (
            <p className="small" style={{ color: "var(--green)", marginTop: 4 }}>
              The drop filled up: Rs {data.refund} of your delivery fee comes back to you.
            </p>
          )}
        </section>

        <section className="card">
          <h3>Your order</h3>
          {order.items.map((i, k) => (
            <div key={k} className="row between small" style={{ marginTop: 4 }}>
              <span>{i.quantity} × {i.name}</span>
              <span>{i.total != null ? `Rs ${i.total}` : ""}</span>
            </div>
          ))}
          {order.couponDiscount > 0 && (
            <div className="row between small" style={{ color: "var(--green)" }}>
              <span>Coupon {order.couponCode}</span>
              <span>− Rs {order.couponDiscount}</span>
            </div>
          )}
          <div className="row between small" style={{ marginTop: 6 }}>
            <b>Total</b>
            <b>Rs {Math.round(data.total * 100) / 100}</b>
          </div>
          <p className="tiny muted" style={{ marginTop: 6 }}>
            Dry run: built from your real Swiggy cart (get_food_cart); no Swiggy order was placed.
          </p>
        </section>

        {showRating && (
          <section className="card">
            <h3>Rate tonight</h3>
            {(["food", "drop", "rider"] as const).map((k) => (
              <div key={k} className="row between" style={{ marginTop: 6 }}>
                <span className="small" style={{ textTransform: "capitalize" }}>{k}</span>
                <Stars value={r[k] ?? null} onRate={(n) => rate(k, n)} size={22} label={`Rate the ${k}`} />
              </div>
            ))}
            {r.food && r.drop && r.rider && <p className="small" style={{ marginTop: 8, color: "var(--green)" }}>Thanks! See you at the next drop.</p>}
          </section>
        )}
      </main>
      <TraceDock />
    </>
  );
}

function fmt(min: number) {
  const t = Math.floor(min) % 1440;
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
