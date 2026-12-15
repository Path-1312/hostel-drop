"use client";

import { useEffect, useState } from "react";
import { usePoll, readQuery, refreshAll } from "@/components/usePoll";
import type { RiderRun, RunStop } from "@/lib/runs";
import type { SlotView } from "@/lib/store";

type RiderData = {
  clock: { label: string; minutes: number };
  slot: SlotView;
  planned: boolean;
  summary: { runs: number; pickedUp: number; orders: number; tripsSaved: number; kitchens: number };
  runs: { id: string; index: number; riderName: string; orders: number; bags: number; hasMine: boolean }[];
  run: RiderRun | null;
  error?: string;
};

const rs = (n: number) => `Rs ${Math.round(n)}`;

export default function RiderPage() {
  const [slotId, setSlotId] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => {
    setSlotId(readQuery("slot") ?? "");
    setRunId(readQuery("run"));
  }, []);
  const url = slotId === null ? null : `/api/rider?${new URLSearchParams({ ...(slotId ? { slot: slotId } : {}), ...(runId ? { run: runId } : {}) })}`;
  const { data, reload } = usePoll<RiderData>(url, 1500);

  async function skipToNextStop() {
    if (!data) return;
    const run = data.run;
    const now = data.clock.minutes;
    const next = run?.stops.find((s) => s.at > now + 0.01 && !s.done);
    const target = !run ? data.slot.cutoff : next ? next.at : data.slot.time + 6;
    await fetch("/api/demo/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set", value: target }),
    });
    refreshAll();
  }

  if (!data) return <main className="page"><p className="muted">Loading run sheet…</p></main>;
  if (data.error) return <main className="page"><p className="muted">{data.error}</p></main>;
  const { slot, run, summary } = data;

  return (
    <main className="page rider">
      <header className="row between">
        <a href="/status" className="small">‹ Your drop</a>
        <span className="pill sim">Simulated for pilot</span>
      </header>

      <section className="card rider-head">
        <p className="muted small">Rider run sheet · {slot.label} Drop</p>
        {run ? (
          <>
            <h1>🛵 {run.riderName} · Run {run.index} of {summary.runs}</h1>
            <div className="chips-row">
              <span className="chip-s">{run.orders.length} orders</span>
              <span className="chip-s">{run.bags} bags</span>
              <span className="chip-s">{run.stops.filter((s) => s.kind === "pickup").length} kitchens</span>
              <span className="chip-s">{run.stops.filter((s) => s.kind === "drop").length} hostels</span>
            </div>
          </>
        ) : (
          <h1>Runs are planned at cut-off ({slot.cutoffLabel})</h1>
        )}
        <p className="small" style={{ marginTop: 8 }}>
          {data.planned ? (
            <>
              <b>{summary.orders} orders → {summary.runs} runs</b> instead of {summary.orders} separate trips ·{" "}
              <b style={{ color: "var(--green)" }}>{summary.tripsSaved} trips saved</b>
            </>
          ) : (
            <>{slot.ordersInSlot} orders so far; the batch closes at {slot.cutoffLabel}.</>
          )}
        </p>
      </section>

      {data.runs.length > 1 && (
        <nav className="run-tabs" aria-label="Runs">
          {data.runs.map((r) => (
            <button
              key={r.id}
              className={`run-tab ${run?.id === r.id ? "on" : ""}`}
              onClick={() => {
                setRunId(r.id);
                window.history.replaceState(null, "", `/rider?slot=${slot.id}&run=${r.id}`);
              }}
            >
              Run {r.index}{r.hasMine ? " ★" : ""}
            </button>
          ))}
        </nav>
      )}

      {run && (
        <section className="card">
          <ol className="stops">
            {run.stops.map((s, i) => (
              <Stop key={i} stop={s} runId={run.id} now={data.clock.minutes} onChange={reload} />
            ))}
          </ol>
          <p className="tiny muted" style={{ marginTop: 6 }}>★ = your order · pickups follow the demo clock</p>
        </section>
      )}

      <button className="btn ghost" onClick={skipToNextStop}>
        ⏩ {run ? "Skip to next stop" : `Skip to cut-off (${slot.cutoffLabel})`} (demo clock)
      </button>

      {run && (
        <section className="card earnings">
          <h3>Earnings for this run</h3>
          <div className="compare" style={{ marginTop: 8 }}>
            <div className="col drop">
              <p className="small"><b>This run</b></p>
              <p className="total">{rs(run.earnings.total)}</p>
              <p className="tiny muted">
                {rs(run.earnings.trip)} trip + {rs(run.earnings.extra)} for {run.orders.length} drops · ~{Math.round(run.earnings.runMinutes)} min
              </p>
              <p className="small"><b>≈ {rs(run.earnings.perHour)}/hour</b></p>
            </div>
            <div className="col">
              <p className="small muted">Same orders as {run.earnings.solo.trips} solo trips</p>
              <p className="total">{rs(run.earnings.solo.total)}</p>
              <p className="tiny muted">~{run.earnings.solo.minutes} min of riding</p>
              <p className="small">≈ {rs(run.earnings.solo.perHour)}/hour</p>
            </div>
          </div>
          <p className="tiny muted" style={{ marginTop: 6 }}>
            Model payout from the deck&apos;s cost assumptions (Rs 58 per solo trip, pooled trip 1.5x + Rs 6 per extra
            stop, 25 min per solo campus trip). Illustrative.
          </p>
        </section>
      )}

      <a className="btn secondary" href="/ops" style={{ textAlign: "center" }}>Ops dashboard (S7) ›</a>
    </main>
  );
}

function Stop({ stop, runId, now, onChange }: { stop: RunStop; runId: string; now: number; onChange: () => void }) {
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const arrived = now >= stop.at - 1;
  const left = stop.orders.filter((o) => !o.handedOverAt);
  const othersLeft = left.filter((o) => !o.mine).length;

  async function verify() {
    setBusy(true);
    try {
      const r = await fetch("/api/rider/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId, hostelId: stop.hostelId, otp }),
      });
      const j = await r.json();
      setMsg(j.ok ? { ok: true, text: `✓ ${j.userName}: ${j.bags} bag${j.bags > 1 ? "s" : ""} handed over` } : { ok: false, text: j.reason });
      if (j.ok) setOtp("");
      onChange();
      refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    await fetch("/api/rider/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId, hostelId: stop.hostelId }),
    });
    onChange();
  }

  return (
    <li className={`stop ${stop.done ? "done" : ""} ${stop.kind}`}>
      <span className="dot" />
      <div className="stop-body">
        <div className="row between">
          <b>
            {stop.kind === "pickup" ? "Pick up" : "Drop"} · {stop.name}
          </b>
          <span className="small muted">{stop.atLabel}</span>
        </div>
        <p className="small muted">
          {stop.orders.length} order{stop.orders.length > 1 ? "s" : ""} · {stop.bags} bag{stop.bags > 1 ? "s" : ""}
          {stop.kind === "drop" && ` · ${stop.orders.length - left.length}/${stop.orders.length} handed over`}
        </p>
        <ul className="stop-orders">
          {stop.orders.map((o) => (
            <li key={o.id} className={o.mine ? "mine" : ""}>
              <span>
                {o.mine ? "★ You" : o.userName} · {o.items.join(", ")}
              </span>
              <span className="nowrap small">
                {o.bags} bag{o.bags > 1 ? "s" : ""}
                {stop.kind === "drop" && (o.handedOverAt ? (o.handedBy === "otp" ? " ✓ OTP" : " ✓") : "")}
              </span>
            </li>
          ))}
        </ul>
        {stop.kind === "drop" && !stop.done && (
          arrived ? (
            <div className="otp-entry">
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  verify();
                }}
              >
                <input
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="OTP"
                  aria-label={`OTP for ${stop.name}`}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                />
                <button className="btn small-btn" disabled={busy || otp.length !== 4}>Verify</button>
              </form>
              {othersLeft > 0 && (
                <button className="btn ghost small-btn" style={{ marginTop: 6 }} onClick={simulate}>
                  Simulate the other {othersLeft} student{othersLeft > 1 ? "s'" : "'s"} OTP{othersLeft > 1 ? "s" : ""}
                </button>
              )}
            </div>
          ) : (
            <p className="tiny muted">OTP entry opens on arrival ({stop.atLabel})</p>
          )
        )}
        {msg && <p className="small" style={{ color: msg.ok ? "var(--green)" : "var(--red)", marginTop: 4 }}>{msg.text}</p>}
      </div>
    </li>
  );
}
