"use client";
/**
 * Swiggy ops view of the Hostel Drop pilot: what the city team watches on a laptop.
 * Numbers come from /api/ops (seeded slots + this session's orders, deck slide 4 maths).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { OpsView } from "@/lib/opsDashboard";

const rs = (n: number | null | undefined, d = 0) =>
  n == null ? "–" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d })}`;
const STATUS: Record<string, { label: string; tone: string }> = {
  open: { label: "Taking orders", tone: "open" },
  batched: { label: "Batched", tone: "busy" },
  cooking: { label: "Kitchens cooking", tone: "busy" },
  picked: { label: "Riders out", tone: "busy" },
  arriving: { label: "At hostels", tone: "busy" },
  done: { label: "Delivered", tone: "done" },
};

/* ---------- hover tooltip ---------- */
type Tip = { x: number; y: number; title: string; rows: [string, string][] } | null;
function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const bind = (title: string, rows: [string, string][]) => ({
    onMouseMove: (e: React.MouseEvent) => setTip({ x: e.clientX, y: e.clientY, title, rows }),
    onMouseLeave: () => setTip(null),
  });
  const node = tip && (
    <div className="ops-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
      <b>{tip.title}</b>
      {tip.rows.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
  return { bind, node };
}

export default function OpsPage() {
  const [v, setV] = useState<OpsView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { bind, node: tipNode } = useTip();

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/ops", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => alive && (setV(j), setErr(null)))
        .catch((e) => alive && setErr(String(e)));
    load();
    const t = setInterval(load, 1500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!v) return <div className="ops-loading">{err ?? "Loading ops view…"}</div>;
  const t = v.today;

  return (
    <div className="ops-page">
      <header className="ops-head">
        <div className="oh-brand">
          <span className="oh-word">Swiggy</span>
          <span className="oh-div" />
          <div>
            <b>Hostel Drop · Ops</b>
            <small>IIT Gandhinagar pilot · Aibaan &amp; Beauki</small>
          </div>
        </div>
        <div className="oh-right">
          <span className="oh-clock">
            <i /> {v.clock}
          </span>
          <Link href="/drop" className="oh-link">
            Student app ↗
          </Link>
        </div>
      </header>

      <main className="ops-main">
        {/* KPI tiles */}
        <section className="kpis">
          <Kpi label="Orders pooled today" value={String(t.orders)} note={`${t.slotsBatched} Drop${t.slotsBatched === 1 ? "" : "s"} batched`} />
          <Kpi
            label="Delivery cost per order"
            value={rs(t.avgCostPerOrder)}
            note={`vs ${rs(v.assumptions.baselineCost)} solo`}
            delta={t.avgCostPerOrder != null ? `−${Math.round((1 - t.avgCostPerOrder / v.assumptions.baselineCost) * 100)}%` : undefined}
          />
          <Kpi label="Solo trips saved" value={String(t.tripsSaved)} note={`${t.runs} rider runs instead of ${t.orders} · ${t.riderHoursSaved.toFixed(1)} rider-hrs`} />
          <Kpi label="Passed to students" value={rs(t.passedToStudents)} note={`Swiggy keeps ${rs(t.keptBySwiggy)} of the saving`} />
          <Kpi label="Average fill" value={t.fillRate != null ? `${Math.round(t.fillRate * 100)}%` : "–"} note="of 15 orders (free delivery)" />
        </section>

        <div className="ops-grid g-8-4">
          {/* Slots table */}
          <section className="card">
            <CardHead title="Today's Drops" sub="One rider plan per Drop, made at the cut-off" />
            <table className="slots">
              <thead>
                <tr>
                  <th>Drop</th>
                  <th>Hostels</th>
                  <th>Status</th>
                  <th className="w-fill">Orders</th>
                  <th className="num">Riders</th>
                  <th className="num">Per rider</th>
                  <th className="num">Cost / order</th>
                  <th className="num">Fee</th>
                </tr>
              </thead>
              <tbody>
                {v.slots.map((s) => {
                  const st = STATUS[s.status] ?? { label: s.status, tone: "busy" };
                  return (
                    <tr key={s.id}>
                      <td>
                        <b>{s.label}</b>
                        {s.extra && <span className="tag-new">Mess Pulse</span>}
                        <small>cut-off {s.cutoffLabel}</small>
                      </td>
                      <td>{s.hostels.join(" & ")}</td>
                      <td>
                        <span className={`st st-${st.tone}`}>
                          <i />
                          {st.label}
                        </span>
                      </td>
                      <td className="w-fill">
                        <div className="fill" {...bind(`${s.label} Drop`, [["Orders", `${s.orders} of 15`], ["Delivery fee", s.fee === 0 ? "Free" : rs(s.fee)]])}>
                          <div className="fill-track">
                            <div className="fill-bar" style={{ width: `${Math.min(1, s.fillRate) * 100}%` }} />
                            <span className="fill-tick" style={{ left: `${(5 / 15) * 100}%` }} />
                          </div>
                          <span className="fill-n">{s.orders}</span>
                        </div>
                      </td>
                      <td className="num">{s.planned ? s.runs : "–"}</td>
                      <td className="num">{s.ordersPerRun != null ? s.ordersPerRun.toFixed(1) : "–"}</td>
                      <td className="num">{rs(s.costPerOrder)}</td>
                      <td className="num">{s.fee === 0 ? "Free" : rs(s.fee)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* Cost per order */}
          <section className="card">
            <CardHead title="Delivery cost per order" sub="What one campus order costs Swiggy to deliver" />
            <CostBars
              bind={bind}
              rows={[
                { label: "Solo delivery (today)", value: v.assumptions.baselineCost, tone: "ctx", note: "Elara: ₹55–60 per order" },
                { label: `Pooled, ${v.assumptions.ordersPerTrip} per rider (model)`, value: v.assumptions.pooledCostAt4, tone: "main", note: "1.5× a solo trip + ₹6 per stop" },
                ...(t.avgCostPerOrder != null ? [{ label: "Tonight's Drops (actual)", value: t.avgCostPerOrder, tone: "main", note: `${t.orders} orders on ${t.runs} runs` }] : []),
              ]}
            />
            <div className="split">
              <div>
                <b>{rs(t.batchingSaving)}</b>
                <span>saved by batching today</span>
              </div>
              <div>
                <b>{rs(t.passedToStudents)}</b>
                <span>back to students as lower fees</span>
              </div>
            </div>
          </section>
        </div>

        <div className="ops-grid g-6-6">
          {/* Forecast vs actual */}
          <section className="card">
            <CardHead title="Mess Pulse forecast vs actual" sub={`Drop orders per meal · forecast = students likely to skip the mess × ${Math.round(v.assumptions.dropShare * 100)}%`} />
            <ForecastChart meals={v.meals} share={v.assumptions.dropShare} bind={bind} />
          </section>

          {/* Mess Pulse per hostel */}
          <section className="card">
            <CardHead title="Mess Pulse · tonight" sub="Students rate the menu; low ratings open extra Drops and pre-alert kitchens" />
            <div className="hostels">
              {v.hostels.map((h) => {
                const low = (h.dinnerRating ?? 5) < 3;
                return (
                  <div className="hostel" key={h.id}>
                    <div className="h-top">
                      <b>{h.name}</b>
                      <small>{h.residents} residents</small>
                    </div>
                    <div className="h-stats">
                      <div>
                        <strong>{h.dinnerRating != null ? h.dinnerRating.toFixed(1) : "–"}★</strong>
                        <span>dinner · {h.dinnerRatings} ratings</span>
                      </div>
                      <div>
                        <strong>~{Math.round(h.dinnerForecast)}</strong>
                        <span>likely to skip</span>
                      </div>
                      <div>
                        <strong>{h.lunchRating != null ? h.lunchRating.toFixed(1) : "–"}★</strong>
                        <span>lunch</span>
                      </div>
                    </div>
                    <div className={`h-flag ${low ? "warn" : ""}`}>{low ? "Low rating · kitchens pre-alerted for dinner" : "Mess looks fine tonight"}</div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="ops-grid g-6-6">
          {/* Kitchen tickets */}
          <section className="card">
            <CardHead title="Kitchen tickets" sub="One ticket per kitchen per Drop, sent at the cut-off" />
            {v.kitchenTickets.length === 0 ? (
              <Empty>Tickets go out when a Drop closes.</Empty>
            ) : (
              <table className="list">
                <thead>
                  <tr>
                    <th>Kitchen</th>
                    <th>Drop</th>
                    <th className="num">Orders</th>
                    <th className="num">Bags</th>
                    <th className="num">Ready by</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {v.kitchenTickets.slice(0, 9).map((k) => (
                    <tr key={k.kitchen + k.slotLabel}>
                      <td>
                        <b>{k.kitchen}</b>
                      </td>
                      <td>{k.slotLabel}</td>
                      <td className="num">{k.orders}</td>
                      <td className="num">{k.bags}</td>
                      <td className="num">{k.readyByLabel}</td>
                      <td className="num">{k.picked ? <span className="ok">Picked up</span> : <span className="pend">Cooking</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Rider runs */}
          <section className="card">
            <CardHead title="Rider runs" sub="Each run: a few kitchens, then the hostel hand-off points" />
            {v.runs.length === 0 ? (
              <Empty>Runs are planned when a Drop closes.</Empty>
            ) : (
              <div className="runs">
                {v.runs.slice(0, 6).map((r) => (
                  <div className="run" key={r.id}>
                    <div className="r-top">
                      <b>{r.rider}</b>
                      <small>
                        {r.slotLabel} · {r.orders} orders · {r.bags} bags
                      </small>
                      <span className={r.state === "done" ? "ok" : r.state === "out" ? "pend" : "wait"}>
                        {r.state === "done" ? "Delivered" : r.state === "out" ? "On run" : "Heading to kitchens"}
                      </span>
                    </div>
                    <div className="r-stops">
                      {[...r.pickups.map((p) => ({ ...p, kind: "k" })), ...r.drops.map((d) => ({ ...d, kind: "h" }))].map((s, i) => (
                        <span key={i} className={`stop ${s.kind} ${s.done ? "done" : ""}`} title={`${s.name} · ${s.atLabel}`}>
                          {s.kind === "h" ? `${s.name} ${s.atLabel}` : s.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Scale */}
        <section className="scale">
          <div className="sc-lead">
            <b>At scale</b>
            <span>Same maths, {v.scale.pooledOrders.toLocaleString("en-IN")} pooled orders a month per 2,000-student campus</span>
          </div>
          <div className="sc-n">
            <strong>{rs(Math.round(v.scale.monthlyContribution / 1000))}k</strong>
            <span>contribution / campus / month</span>
          </div>
          <div className="sc-n">
            <strong>{Math.round(v.scale.riderHoursFreedPerMonth).toLocaleString("en-IN")}</strong>
            <span>rider-hours freed / campus / month</span>
          </div>
          <div className="sc-n">
            <strong>₹{Math.round(v.scale.yearly.contribution / 1e7)} Cr</strong>
            <span>a year at 500 campuses</span>
          </div>
          <div className="sc-n">
            <strong>{(v.scale.yearly.pooledOrders / 1e6).toFixed(0)} Mn</strong>
            <span>pooled orders a year</span>
          </div>
        </section>
      </main>
      {tipNode}
    </div>
  );
}

function Kpi({ label, value, note, delta }: { label: string; value: string; note: string; delta?: string }) {
  return (
    <div className="kpi">
      <span className="k-label">{label}</span>
      <div className="k-val">
        <strong>{value}</strong>
        {delta && <span className="k-delta">{delta}</span>}
      </div>
      <span className="k-note">{note}</span>
    </div>
  );
}

function CardHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="card-head">
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

type Bind = ReturnType<typeof useTip>["bind"];

/* Horizontal bars, one series: solo cost as grey context, pooled costs in orange. */
function CostBars({ rows, bind }: { rows: { label: string; value: number; tone: string; note: string }[]; bind: Bind }) {
  const max = Math.max(...rows.map((r) => r.value)) * 1.08;
  return (
    <div className="cost">
      {rows.map((r) => (
        <div className="c-row" key={r.label} {...bind(r.label, [["Cost per order", rs(r.value, 2)], ["How", r.note]])}>
          <span className="c-label">{r.label}</span>
          <div className="c-track">
            <div className={`c-bar ${r.tone}`} style={{ width: `${(r.value / max) * 100}%` }} />
            <span className="c-val" style={{ left: `calc(${(r.value / max) * 100}% + 8px)` }}>
              {rs(r.value)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* Grouped columns: forecast (blue) vs actual (orange) per meal. One y-axis, direct labels on caps. */
function ForecastChart({ meals, share, bind }: { meals: OpsView["meals"]; share: number; bind: Bind }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const H = 230;
  const pad = { l: 34, r: 8, t: 22, b: 30 };
  const top = Math.max(10, ...meals.flatMap((m) => [m.dropForecast, m.actual]));
  const step = top > 40 ? 20 : top > 20 ? 10 : 5;
  const yMax = Math.ceil(top / step) * step;
  const ticks = Array.from({ length: yMax / step + 1 }, (_, i) => i * step);
  const y = (n: number) => pad.t + (H - pad.t - pad.b) * (1 - n / yMax);
  const band = (w - pad.l - pad.r) / meals.length;
  const bw = 24;
  const r = 4;
  const col = (x: number, val: number) => {
    const y0 = y(0);
    const y1 = y(val);
    const h = y0 - y1;
    if (h <= 0) return "";
    const rr = Math.min(r, h);
    return `M${x},${y0} V${y1 + rr} Q${x},${y1} ${x + rr},${y1} H${x + bw - rr} Q${x + bw},${y1} ${x + bw},${y1 + rr} V${y0} Z`;
  };
  return (
    <div className="fc" ref={ref}>
      <div className="legend">
        <span>
          <i style={{ background: "var(--s-forecast)" }} /> Forecast (Mess Pulse)
        </span>
        <span>
          <i style={{ background: "var(--s-actual)" }} /> Actual orders
        </span>
      </div>
      <svg width={w} height={H} role="img" aria-label="Forecast versus actual Drop orders per meal">
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={pad.l} x2={w - pad.r} y1={y(tk)} y2={y(tk)} className="grid" />
            <text x={pad.l - 8} y={y(tk) + 4} className="axis" textAnchor="end">
              {tk}
            </text>
          </g>
        ))}
        {meals.map((m, i) => {
          const cx = pad.l + band * i + band / 2;
          const xf = cx - bw - 1;
          const xa = cx + 1;
          const tip = bind(`${m.label} · ${m.slots.join(", ") || "no Drop"}`, [
            ["Likely to skip the mess", String(Math.round(m.skipForecast))],
            [`Forecast Drop orders (×${Math.round(share * 100)}%)`, String(Math.round(m.dropForecast))],
            [m.final ? "Actual orders" : "Orders so far", String(m.actual)],
          ]);
          return (
            <g key={m.meal}>
              <rect x={cx - band / 2 + 4} y={pad.t} width={band - 8} height={H - pad.t - pad.b} fill="transparent" {...tip} />
              <path d={col(xf, m.dropForecast)} fill="var(--s-forecast)" pointerEvents="none" />
              <path d={col(xa, m.actual)} fill="var(--s-actual)" opacity={m.final ? 1 : 0.55} pointerEvents="none" />
              <text x={xf + bw / 2} y={y(m.dropForecast) - 6} className="val" textAnchor="middle">
                {Math.round(m.dropForecast)}
              </text>
              <text x={xa + bw / 2} y={y(m.actual) - 6} className="val" textAnchor="middle">
                {m.actual}
              </text>
              <text x={cx} y={H - 10} className="cat" textAnchor="middle">
                {m.label}
                {!m.final ? " (so far)" : ""}
              </text>
            </g>
          );
        })}
        <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} className="base" />
      </svg>
    </div>
  );
}
