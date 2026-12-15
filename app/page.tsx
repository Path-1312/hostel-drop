"use client";

import { useEffect, useState } from "react";
import FeeMeter from "@/components/FeeMeter";
import Stars from "@/components/Stars";
import TraceDock from "@/components/TraceDock";
import { usePoll, refreshAll } from "@/components/usePoll";
import type { SlotView } from "@/lib/store";
import type { SlotDish } from "@/lib/agent/dishes";

type Home = {
  demoMode: boolean;
  clock: { label: string };
  hostelId: string;
  budget: { weekly: number; spent: number; left: number };
  mess: {
    hostelName: string;
    items: string[];
    avgRating: number;
    ratingCount: number;
    myRating: number | null;
    menuFactor: number;
    forecast: { expected: number; rounded: number; openExtraSlot: boolean; explain: string };
  };
  nextSlot: SlotView | null;
  slots: SlotView[];
  activeOrder: { id: string; slotLabel: string; status: string; otp: string } | null;
};

const STATUS_TEXT: Record<string, string> = {
  open: "Joined · waiting for cut-off",
  batched: "Batched",
  cooking: "Kitchens cooking",
  picked: "Rider on the way",
  arriving: "Arriving now",
  done: "Delivered",
};

export default function HomePage() {
  const { data: home } = usePoll<Home>("/api/home", 2000);
  const [picks, setPicks] = useState<SlotDish[] | null>(null);
  const [picksError, setPicksError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [rating, setRating] = useState(false);

  const slotId = home?.nextSlot?.id;
  useEffect(() => {
    if (!slotId) return;
    setPicks(null);
    fetch(`/api/home/picks?slot=${slotId}`)
      .then((r) => r.json())
      .then((j) => {
        setPicks(j.picks ?? []);
        setPicksError(j.error ?? null);
      })
      .catch((e) => setPicksError(String(e)));
  }, [slotId]);

  async function rate(stars: number) {
    setRating(true);
    try {
      const r = await fetch("/api/mess/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stars }),
      });
      const j = await r.json();
      const f = j.mess.forecast;
      const extra = (j.slots as SlotView[]).find((s) => s.extra);
      const next = j.nextSlot as SlotView | null;
      setBanner(
        `Mess Pulse: ~${f.rounded} skip-the-mess orders expected tonight. ` +
          (next ? `${next.label} Drop open` : "No drop open right now") +
          (extra && f.openExtraSlot ? `, extra ${extra.label} Drop added.` : "."),
      );
      refreshAll();
    } finally {
      setRating(false);
    }
  }

  if (!home) return <main className="page"><p className="muted">Loading tonight…</p></main>;
  const { mess, nextSlot, budget } = home;
  const others = home.slots.filter((s) => s.id !== nextSlot?.id);

  return (
    <>
      <main className="page home">
        <header className="row between">
          <div>
            <h1>{mess.hostelName} · Tonight</h1>
            <p className="muted small">IIT Gandhinagar · {home.clock.label}</p>
          </div>
          <span className="small muted">
            <a className="muted" href="/ops">Ops</a> · <a className="muted" href="/dev">Setup</a>
          </span>
        </header>

        {banner && (
          <div className="banner" role="status" onClick={() => setBanner(null)}>
            <span>🔔</span>
            <p>{banner}</p>
          </div>
        )}

        {home.activeOrder && (
          <a className="card order-link" href={`/status?id=${home.activeOrder.id}`}>
            <div>
              <p className="small muted">Your {home.activeOrder.slotLabel} drop</p>
              <b>{STATUS_TEXT[home.activeOrder.status] ?? home.activeOrder.status}</b>
            </div>
            <div style={{ textAlign: "right" }}>
              <p className="small muted">OTP</p>
              <b className="otp-mini">{home.activeOrder.otp}</b>
            </div>
          </a>
        )}

        {/* Mess Pulse */}
        <section className="card">
          <div className="row between">
            <h2>Mess Pulse</h2>
            <span className="pill sim">Simulated for pilot</span>
          </div>
          <p style={{ marginTop: 6 }}>
            <span className="muted small">Dinner:</span> {mess.items.join(", ")}
          </p>
          <p className="small" style={{ marginTop: 10 }}>
            Hostel rating <b className="big-num">{mess.avgRating.toFixed(1)}</b>/5{" "}
            <span className="muted">· {mess.ratingCount} ratings</span>
          </p>
          <div className="row between" style={{ marginTop: 6 }}>
            <span className="small muted">{mess.myRating ? `You rated ${mess.myRating}★` : "Rate it:"}</span>
            <Stars value={mess.myRating} onRate={rating ? undefined : rate} label="Rate tonight's mess dinner" />
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>
            Forecast: <b>~{mess.forecast.rounded}</b> skip-the-mess orders
            {mess.forecast.openExtraSlot ? " · extra slot opened" : ""}
            <br />
            <span className="tiny">{mess.forecast.explain}</span>
          </p>
        </section>

        {/* Next Drop */}
        {nextSlot ? (
          <section className="card slot-card">
            <div className="row between">
              <h2>{nextSlot.label} DROP</h2>
              <span className="small">
                closes {nextSlot.cutoffLabel} · <b>{nextSlot.minutesToCutoff} min</b>
              </span>
            </div>
            <p className="muted small" style={{ margin: "2px 0 10px" }}>
              {nextSlot.hostelNames.join(" & ")} · pick up at your hostel entrance
            </p>
            <FeeMeter slot={nextSlot} />
          </section>
        ) : (
          <section className="card">
            <h2>No drop open right now</h2>
            <p className="muted small">The next one appears here when it opens.</p>
          </section>
        )}

        {/* Drop Buddy */}
        <a className="card buddy-cta" href="/buddy">
          <div>
            <h2>Drop Buddy</h2>
            <p className="muted small">&ldquo;What are you craving tonight?&rdquo;</p>
          </div>
          <span className="btn">Ask Drop Buddy ›</span>
        </a>

        {/* Picks */}
        {nextSlot && (
          <section className="card">
            <h3>Picks that make the {nextSlot.label} drop</h3>
            {!picks && !picksError && <p className="muted small" style={{ marginTop: 8 }}>Checking Swiggy…</p>}
            {picksError && !picks?.length && (
              <p className="small" style={{ marginTop: 8, color: "var(--red)" }}>
                {picksError} {/sign/i.test(picksError) && <a href="/dev">Connect Swiggy</a>}
              </p>
            )}
            <ul className="picks">
              {picks?.map((p) => (
                <li key={p.menuItemId}>
                  <a href={`/buddy?q=${encodeURIComponent(`${p.name} under ${Math.ceil(p.price ?? 0)}`)}`}>
                    <span>
                      <span className={`veg-dot ${p.isVeg === false ? "nonveg" : ""}`} /> <b>{p.name}</b>
                      <span className="muted small"> · {p.restaurantName}</span>
                    </span>
                    <span className="small nowrap">
                      Rs {p.price} · {p.etaMinutes} min
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="tiny muted" style={{ marginTop: 6 }}>Live from Swiggy: search_menu + search_restaurants</p>
          </section>
        )}

        {/* Budget */}
        <section className="card">
          <div className="row between">
            <h3>Weekly food budget</h3>
            <span className="small">
              <b>Rs {budget.left}</b> left of {budget.weekly}
            </span>
          </div>
          <div className="meter-bar" style={{ marginTop: 8 }}>
            <div className="meter-fill" style={{ width: `${Math.min(100, (budget.spent / budget.weekly) * 100)}%`, background: "#9aa0ad" }} />
          </div>
        </section>

        {others.length > 0 && (
          <section className="card">
            <h3>Other drops today</h3>
            <ul className="slot-list">
              {others.map((s) => (
                <li key={s.id} className="row between small">
                  <span>
                    <b>{s.label}</b> {s.extra && <span className="pill ok">new</span>}
                  </span>
                  <span className="muted">
                    {s.status === "done" ? "delivered" : s.status === "open" ? `${s.ordersInSlot} joined · closes ${s.cutoffLabel}` : s.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <TraceDock />
    </>
  );
}
