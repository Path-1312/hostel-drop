"use client";

import { useState } from "react";
import { usePoll } from "@/components/usePoll";
import type { OpsView } from "@/lib/opsDashboard";

const rs = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : `Rs ${n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d })}`;
const pct = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const cr = (n: number) => `Rs ${(n / 1e7).toFixed(0)} Cr`;

const STATUS: Record<string, string> = {
  open: "taking orders",
  batched: "batched",
  cooking: "cooking",
  picked: "on the way",
  arriving: "arriving",
  done: "delivered",
};

export default function OpsPage() {
  const { data: v } = usePoll<OpsView>("/api/ops", 2000);
  if (!v) return <main className="page ops-page"><p className="muted">Loading ops…</p></main>;
  const t = v.today;
  const a = v.assumptions;

  return (
    <main className="page ops-page">
      <header className="row between">
        <div>
          <p className="muted small">Swiggy ops view · for the judge</p>
          <h1>Hostel Drop · IIT Gandhinagar · today</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="pill sim">Simulated for pilot</span>
          <a className="small" href="/">Student app ›</a>
        </div>
      </header>

      <section className="kpis">
        <div className="kpi hero">
          <p className="kpi-label">Cost per order</p>
          <p className="kpi-value">
            <s>{rs(a.baselineCost)}</s> → {rs(a.pooledCostAt4, 2)}
          </p>
          <p className="kpi-sub">
            pooled, {a.ordersPerTrip} orders per run · today&apos;s batched slots: <b>{rs(t.avgCostPerOrder, 2)}</b>
          </p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Rider trips saved today</p>
          <p className="kpi-value">{t.tripsSaved}</p>
          <p className="kpi-sub">{t.orders} orders in {t.runs} runs · ≈ {t.riderHoursSaved.toFixed(1)} rider-hours</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Passed to students</p>
          <p className="kpi-value">{rs(t.passedToStudents)}</p>
          <p className="kpi-sub">
            of {rs(t.batchingSaving)} saved by batching · Swiggy keeps {rs(t.keptBySwiggy)}
          </p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Fill rate</p>
          <p className="kpi-value">{pct(t.fillRate)}</p>
          <p className="kpi-sub">of 15 orders (free delivery), {t.slotsBatched} batched slot{t.slotsBatched === 1 ? "" : "s"}</p>
        </div>
      </section>

      <div className="ops-grid">
        <section className="card">
          <div className="row between">
            <h2>Forecast vs actual Drop orders</h2>
            <span className="muted small">at {v.clock}</span>
          </div>
          <ForecastChart meals={v.meals} />
          <p className="tiny muted" style={{ marginTop: 6 }}>
            Forecast = Mess Pulse skip-the-mess orders (both hostels) × {Math.round(a.dropShare * 100)}% that go through a Drop
            (slide 4). Actual = seeded classmates&apos; orders + yours (simulated).
          </p>
        </section>

        <section className="card">
          <h2>Mess Pulse by hostel</h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Hostel</th>
                <th className="num">Residents</th>
                <th className="num">Dinner rating</th>
                <th className="num">Lunch rating</th>
                <th className="num">Skip-the-mess forecast (dinner)</th>
              </tr>
            </thead>
            <tbody>
              {v.hostels.map((h) => (
                <tr key={h.id}>
                  <td>{h.name}</td>
                  <td className="num">{h.residents}</td>
                  <td className="num">
                    {h.dinnerRating.toFixed(1)} <span className="muted">({h.dinnerRatings})</span>
                  </td>
                  <td className="num">{h.lunchRating.toFixed(1)}</td>
                  <td className="num">~{Math.ceil(h.dinnerForecast)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny muted" style={{ marginTop: 6 }}>An extra slot opens when a hostel&apos;s forecast goes above 25.</p>
        </section>
      </div>

      <section className="card">
        <h2>Slots today</h2>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Slot</th>
                <th>Status</th>
                <th className="num">Orders</th>
                <th className="num">Fill</th>
                <th className="num">Runs</th>
                <th className="num">Trips saved</th>
                <th className="num">Cost / order</th>
                <th className="num">Delivery fee</th>
                <th className="num">To students</th>
              </tr>
            </thead>
            <tbody>
              {v.slots.map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.label}</b> <span className="muted">{s.meal.replace("_", " ")}</span>
                  </td>
                  <td>{STATUS[s.status] ?? s.status}</td>
                  <td className="num">{s.orders}</td>
                  <td className="num">{pct(s.fillRate)}</td>
                  <td className="num">{s.planned ? s.runs : "—"}</td>
                  <td className="num">{s.planned ? s.tripsSaved : "—"}</td>
                  <td className="num">{s.costPerOrder != null ? rs(s.costPerOrder, 2) : <span className="muted">at cut-off</span>}</td>
                  <td className="num">{s.fee === 0 ? "FREE" : rs(s.fee)}</td>
                  <td className="num">{rs(s.passedToStudents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny muted" style={{ marginTop: 6 }}>
          Cost / order = {rs(a.baselineCost)} × 1.5 ÷ orders per run + Rs 6 for extra hostel stops. To students = (Rs {a.standardFee} standard fee −
          the fee the drop ended on) × orders. A full drop (free delivery) passes almost the whole saving to students.
        </p>
      </section>

      <section className="card scale">
        <h2>At scale (deck slide 4)</h2>
        <div className="scale-grid">
          <div>
            <p className="kpi-label">Per campus / month</p>
            <p className="scale-num">{Math.round(v.scale.pooledOrders).toLocaleString("en-IN")} pooled orders</p>
            <p className="small">{rs(Math.round(v.scale.monthlyContribution / 1000) * 1000)} contribution · ≈ {Math.round(v.scale.riderHoursFreedPerMonth).toLocaleString("en-IN")} rider-hours freed</p>
          </div>
          <div>
            <p className="kpi-label">500 campuses / year</p>
            <p className="scale-num">{cr(v.scale.yearly.contribution)} contribution</p>
            <p className="small">
              {cr(v.scale.yearly.newGov)} new GOV · {(v.scale.yearly.pooledOrders / 1e6).toFixed(0)} Mn pooled orders
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

function ForecastChart({ meals }: { meals: OpsView["meals"] }) {
  const [hover, setHover] = useState<string | null>(null);
  // headroom so the printed value always fits to the right of the longest bar
  const max = Math.max(1, ...meals.map((m) => Math.max(m.actual, m.dropForecast))) * 1.45;
  return (
    <div className="fc" role="img" aria-label="Forecast versus actual Drop orders by meal">
      <p className="fc-key small muted">
        <span className="fc-key-bar" /> actual &nbsp; <span className="fc-key-tick" /> forecast
      </p>
      {meals.map((m) => {
        const tip = `${m.label}: ${m.actual} actual${m.final ? "" : " so far"} vs ~${m.dropForecast.toFixed(1)} forecast (${m.skipForecast.toFixed(1)} skip-the-mess × 40%)`;
        return (
          <div
            key={m.meal}
            className="fc-row"
            onMouseEnter={() => setHover(m.meal)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(m.meal)}
            onBlur={() => setHover(null)}
            tabIndex={0}
            aria-label={tip}
          >
            <span className="fc-label small">
              {m.label}
              <span className="muted tiny"> {m.slots.join(", ")}</span>
            </span>
            <div className="fc-track">
              <div className="fc-bar" style={{ width: `${(m.actual / max) * 100}%` }} />
              <div className="fc-tick" style={{ left: `${(m.dropForecast / max) * 100}%` }} />
              <span className="fc-val small" style={{ left: `calc(${(m.actual / max) * 100}% + 6px)` }}>
                <b>{m.actual}</b>
                {m.final ? "" : " so far"} <span className="muted">/ ~{m.dropForecast.toFixed(0)}</span>
              </span>
              {hover === m.meal && <div className="fc-tip small">{tip}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
