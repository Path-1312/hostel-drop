"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Screen, Skeleton, Stars, TopBar, rs } from "@/components/ui/bits";
import { usePoll, readQuery } from "@/components/usePoll";
import type { SlotView, DropOrder } from "@/lib/store";

type OrderResp = {
  order: DropOrder;
  slot: SlotView;
  currentFee: number;
  refund: number;
  total: number;
  saving: { vsAlone: number; aloneFeeEstimated: boolean };
  clock: { minutes: number; label: string };
  dropPoint: string;
  runs: { runs: number; pickedUp: number; orders: number; tripsSaved: number; kitchens: number };
  myRun: { id: string; index: number; riderName: string; pickups: number } | null;
  handedOver: { at: number; by: string } | null;
  error?: string;
};

const fmt = (min: number) => {
  const t = Math.floor(min) % 1440;
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${String(t % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Kitchens → rider → campus, with the rider moving along as the Drop progresses. */
function Route({ kitchens, progress, done }: { kitchens: number; progress: number; done: boolean }) {
  const n = Math.max(1, Math.min(4, kitchens));
  const x = 70 + progress * 220;
  return (
    <div className="route">
      <svg viewBox="0 0 354 92" role="img" aria-label="Route from kitchens to your hostel">
        <path d="M60 46 C 130 10, 220 82, 300 46" stroke="rgba(255,255,255,0.25)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" fill="none" />
        <path
          d="M60 46 C 130 10, 220 82, 300 46"
          stroke={done ? "#4fe0a8" : "#fc8019"}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
          pathLength={1}
          strokeDasharray={`${progress} 1`}
          style={{ transition: "stroke-dasharray 1s" }}
        />
        {Array.from({ length: n }, (_, i) => (
          <g key={i} transform={`translate(${14 + (i % 2) * 22}, ${18 + Math.floor(i / 2) * 32 + (n <= 2 ? 14 : 0)})`}>
            <rect width="20" height="20" rx="6" fill="rgba(255,255,255,0.14)" />
            <path d="M5 9 6 6h8l1 3M6 9v6h8V9" stroke="#ffd2ae" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
          </g>
        ))}
        <g transform="translate(306, 22)">
          <rect width="40" height="48" rx="8" fill="rgba(255,255,255,0.14)" />
          <path d="M12 38V16h16v22M16 22h2M22 22h2M16 28h2M22 28h2" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
        <g transform={`translate(${x - 16}, ${46 - 16 + Math.sin(progress * Math.PI) * -2})`} style={{ transition: "transform 1s" }}>
          <circle cx="16" cy="16" r="16" fill={done ? "#1ba672" : "#fc8019"} />
          <path d="M9 19.5a2.5 2.5 0 1 0 0 .1M23 19.5a2.5 2.5 0 1 0 0 .1M9 19.5l3-6h4l3 6M16 13.5l-1-3h2.5" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <text x="14" y="88" fill="rgba(255,255,255,0.6)" fontSize="10" fontWeight="600">
          {kitchens} kitchen{kitchens === 1 ? "" : "s"}
        </text>
        <text x="346" y="88" fill="rgba(255,255,255,0.6)" fontSize="10" fontWeight="600" textAnchor="end">
          IIT Gandhinagar
        </text>
      </svg>
    </div>
  );
}

/** S6 + S7: the Drop's status (batched, not six live maps), the refund as it fills, and the OTP hand-off. */
export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data } = usePoll<OrderResp>(`/api/orders?id=${id}`, 1000);
  const [joined, setJoined] = useState(false);
  const [rating, setRating] = useState<{ food?: number; drop?: number; rider?: number }>({});

  useEffect(() => {
    if (readQuery("joined")) {
      setJoined(true);
      window.history.replaceState(null, "", `/order/${id}`);
    }
  }, [id]);

  async function rate(k: "food" | "drop" | "rider", n: number) {
    setRating((r) => ({ ...r, [k]: n }));
    await fetch("/api/orders/rate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, [k]: n }) });
  }

  if (!data || !data.order) {
    return (
      <Screen className="top-dark">
        <div className="track-top" style={{ height: 260 }} />
        <div style={{ padding: 12, display: "grid", gap: 12 }}>
          {data?.error ? <div className="err-box">{data.error}</div> : <Skeleton h={200} r={18} />}
        </div>
      </Screen>
    );
  }

  const { order, slot, myRun, runs, handedOver } = data;
  const now = data.clock.minutes;
  const mine = order.hostelId;
  const myStop = slot.timeline.find((t) => t.key === (mine === "A" ? "hostelA" : "hostelB"))!;
  const firstStop = slot.timeline.find((t) => t.key === "hostelA")!;
  const hostelName = myStop.label;
  const arrived = now >= myStop.at - 1;
  const status = handedOver ? "handed" : arrived ? "arriving" : slot.status;
  const rider = myRun?.riderName ?? "Your rider";

  const start = order.joinedAt;
  const end = myStop.at;
  const pickedAt = slot.timeline.find((t) => t.key === "picked")!.at;
  const progress = handedOver ? 1 : now < pickedAt ? 0.06 + 0.14 * Math.max(0, Math.min(1, (now - start) / (pickedAt - start))) : 0.2 + 0.8 * Math.min(1, (now - pickedAt) / (end - pickedAt));

  const head: Record<string, { k: string; h: string; s: string }> = {
    open: {
      k: "YOU'RE IN",
      h: `${slot.label} Drop · ${slot.ordersInSlot} joined`,
      s: `Orders close at ${slot.cutoffLabel}. Then your hostel's orders are batched into a few riders.`,
    },
    batched: { k: "BATCHED WITH YOUR HOSTEL", h: `Arriving at ${myStop.timeLabel}`, s: `${runs.orders} orders → ${runs.runs} riders instead of ${runs.orders} separate trips.` },
    cooking: { k: "KITCHENS ARE COOKING", h: `Arriving at ${myStop.timeLabel}`, s: `${order.restaurant} is cooking to the slot and packing with your hostel tag.` },
    picked: {
      k: "ON THE WAY",
      h: `Arriving at ${myStop.timeLabel}`,
      s: `${rider} picked up from ${myRun?.pickups ?? slot.kitchens.length} kitchens${mine === "B" ? `, first stop ${firstStop.label}` : ""}.`,
    },
    arriving: { k: "AT YOUR HOSTEL", h: `Your Drop is at ${hostelName}`, s: `Meet ${rider} at the ${data.dropPoint}. Show your OTP.` },
    done: { k: "AT YOUR HOSTEL", h: `Your Drop is at ${hostelName}`, s: `Meet ${rider} at the ${data.dropPoint}. Show your OTP.` },
    handed: { k: `COLLECTED · ${handedOver ? fmt(handedOver.at) : ""}`, h: "Enjoy your meal!", s: `Picked up at the ${data.dropPoint}. ${runs.tripsSaved} trips saved tonight.` },
  };
  const H = head[status] ?? head.open;
  const green = status === "handed";

  const steps = [
    { label: "Joined the Drop", sub: `${order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}`, at: order.joinedAt },
    { label: "Batched with your hostel", sub: `Orders closed at ${slot.cutoffLabel}`, at: slot.cutoff },
    { label: "Kitchens cooking to the slot", sub: "One ticket per kitchen, ready by pickup", at: slot.timeline.find((t) => t.key === "cooking")!.at },
    { label: `Picked up by ${rider}`, sub: `${myRun?.pickups ?? slot.kitchens.length} kitchens, one trip`, at: pickedAt },
    ...(mine === "B" ? [{ label: `First stop: ${firstStop.label}`, sub: "Classmates collect there", at: firstStop.at }] : []),
    { label: `At ${hostelName} main entrance`, sub: "Show your OTP to collect", at: myStop.at },
  ];
  const currentIdx = handedOver ? steps.length : steps.findIndex((s) => now < s.at);

  const fullAtJoin = order.feeAtJoin === 0;
  const showFill = (joined && fullAtJoin) || data.refund > 0;

  return (
    <Screen className={green ? "top-green" : "top-dark"}>
      <div className={`track-top ${green ? "green" : ""}`}>
        <TopBar
          backHref="/drop"
          right={
            <Link href="/" className="icon-btn soft" aria-label="Swiggy home" style={{ background: "rgba(255,255,255,0.12)", color: "#fff" }}>
              <Icon name="home" size={18} />
            </Link>
          }
        />
        <div className="tt-status">{H.k}</div>
        <h1>{H.h}</h1>
        <p className="tt-sub">{H.s}</p>
        <Route kitchens={Math.max(slot.kitchens.length, myRun?.pickups ?? 1)} progress={progress} done={green} />
      </div>

      {showFill && (
        <div className="fill-banner">
          <span className="fb-icon">
            <Icon name="gift" size={20} />
          </span>
          <div>
            {data.refund > 0 ? (
              <>
                <b>The Drop filled up: delivery is now FREE</b>
                <p>{rs(data.refund)} goes back to your Swiggy Money.</p>
              </>
            ) : (
              <>
                <b>You made it {Math.max(15, slot.ordersInSlot)}! Delivery is FREE</b>
                <p>Your order filled the Drop. Free delivery for everyone in it.</p>
              </>
            )}
          </div>
        </div>
      )}

      {!handedOver && (
        <div className={`otp-card ${arrived ? "big" : ""}`} style={{ marginTop: 12 }}>
          {arrived ? (
            <>
              <p>
                Show this to <b>{rider}</b> at the entrance
              </p>
              <div className="oc-digits">
                {order.otp.split("").map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <p>
                {order.bagCount} bag{order.bagCount > 1 ? "s" : ""} tagged <b>{hostelName}</b> · {order.restaurant}
              </p>
            </>
          ) : (
            <>
              <div className="oc-digits">
                {order.otp.split("").map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <div>
                <b>Hand-off OTP</b>
                <p>Show it at the {data.dropPoint} to collect your bag.</p>
              </div>
            </>
          )}
        </div>
      )}

      {handedOver && (
        <div className="track-card">
          <h3>Rate tonight&apos;s Drop</h3>
          <div className="rate-row">
            <span>Food from {order.restaurant}</span>
            <Stars value={rating.food ?? order.rating?.food} onRate={(n) => rate("food", n)} size={22} />
          </div>
          <div className="rate-row">
            <span>Drop on time?</span>
            <Stars value={rating.drop ?? order.rating?.drop} onRate={(n) => rate("drop", n)} size={22} />
          </div>
          <div className="rate-row">
            <span>{rider}</span>
            <Stars value={rating.rider ?? order.rating?.rider} onRate={(n) => rate("rider", n)} size={22} />
          </div>
        </div>
      )}

      <div className="track-card">
        <h3>Drop status</h3>
        <div className="timeline">
          {steps.map((s, i) => {
            const done = handedOver ? true : now >= s.at;
            const isNow = !done && i === currentIdx;
            return (
              <div key={s.label} className={`tl-step ${done ? "done" : isNow ? "now" : "pending"}`}>
                <span className="tl-dot">{done && <Icon name="check" size={13} stroke={3.2} />}</span>
                <div>
                  <b>{s.label}</b>
                  <p>{s.sub}</p>
                </div>
                <span className="tl-time">{fmt(s.at)}</span>
              </div>
            );
          })}
          {handedOver && (
            <div className="tl-step done">
              <span className="tl-dot">
                <Icon name="check" size={13} stroke={3.2} />
              </span>
              <div>
                <b>Collected with OTP</b>
                <p>Handed over by {rider}</p>
              </div>
              <span className="tl-time">{fmt(handedOver.at)}</span>
            </div>
          )}
        </div>
      </div>

      {slot.status !== "open" && runs.runs > 0 && (
        <div className="track-card">
          <h3>Your hostel&apos;s Drop tonight</h3>
          <div className="batch-stats">
            <div>
              <strong>{runs.orders}</strong>
              <small>orders</small>
            </div>
            <div>
              <strong>{runs.runs}</strong>
              <small>riders</small>
            </div>
            <div>
              <strong>{runs.tripsSaved}</strong>
              <small>trips saved</small>
            </div>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 10 }}>
            {runs.kitchens} city kitchens cooked to the same slot, so {runs.runs} riders carry what would have been {runs.orders} separate trips to campus.
          </p>
        </div>
      )}

      <div className="track-card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 8 }}>{order.restaurant}</h3>
        {order.items.map((i) => (
          <div key={i.name} className="bill-row">
            <span>
              {i.quantity} × {i.name}
            </span>
            <span>{rs(i.total)}</span>
          </div>
        ))}
        <div className="dashed" />
        <div className="bill-row">
          <span>Item total</span>
          <span>{rs(order.itemTotal)}</span>
        </div>
        <div className="bill-row">
          <span>Drop delivery</span>
          <span>
            {data.refund > 0 && <s>{rs(order.feeAtJoin)}</s>}
            {data.currentFee === 0 ? <span className="green">FREE</span> : rs(data.currentFee)}
          </span>
        </div>
        {order.taxes > 0 && (
          <div className="bill-row muted">
            <span>Taxes &amp; charges</span>
            <span>{rs(order.taxes)}</span>
          </div>
        )}
        {order.couponDiscount > 0 && (
          <div className="bill-row">
            <span>Coupon {order.couponCode}</span>
            <span className="green">−{rs(order.couponDiscount)}</span>
          </div>
        )}
        <div className="dashed" />
        <div className="bill-total">
          <span>Paid</span>
          <span>{rs(data.total)}</span>
        </div>
        {data.saving.vsAlone > 0 && (
          <p style={{ marginTop: 10, fontSize: 12.5, color: "var(--green-deep)", fontWeight: 700 }}>
            You saved {rs(data.saving.vsAlone)} on delivery vs ordering alone
          </p>
        )}
      </div>
    </Screen>
  );
}
