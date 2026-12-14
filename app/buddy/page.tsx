"use client";

import { useEffect, useRef, useState } from "react";
import FeeMeter from "@/components/FeeMeter";
import TracePanel, { type TraceRow } from "@/components/TracePanel";
import type { SlotView } from "@/lib/store";
import { usePoll, readQuery } from "@/components/usePoll";
import type { DishOption } from "@/lib/agent/session";
import type { CartView } from "@/lib/swiggy/normalize";
import type { StreamEvent } from "@/lib/agent/run";

type Msg =
  | { role: "user"; text: string }
  | { role: "buddy"; text: string }
  | { role: "options"; options: DishOption[]; note?: string }
  | { role: "error"; text: string; needsLogin?: boolean };

// The three prompts the team tests and films (brief section 7)
const SUGGESTIONS = [
  "spicy, under 150, for the 8:45 drop",
  "something light and veg, under 120",
  "biryani for me and my roommate under 300",
];

function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `s${Date.now()}${Math.random().toString(36).slice(2)}`;
  }
}

export default function BuddyPage() {
  const [sessionId, setSessionId] = useState("");
  const { data: slotData } = usePoll<{ slot: SlotView | null; demoMode: boolean }>("/api/slots", 2000);
  const slot = slotData?.slot ?? null;
  const demoMode = !!slotData?.demoMode;
  const [autoAsk, setAutoAsk] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: "buddy", text: "Hey! Mess menu not working out? Tell me what you feel like and your budget. I'll only show food that makes the Hostel B drop." },
  ]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [rows, setRows] = useState<TraceRow[]>([]);
  const [provider, setProvider] = useState<string>();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [showTrace, setShowTrace] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSessionId(newId());
    const q = readQuery("q");
    if (q) {
      setAutoAsk(q);
      window.history.replaceState(null, "", "/buddy");
    }
  }, []);

  // a pick tapped on Home arrives as ?q=... and is asked straight away
  useEffect(() => {
    if (autoAsk && sessionId) {
      setAutoAsk(null);
      send(autoAsk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAsk, sessionId]);

  useEffect(() => {
    if (!showTrace) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShowTrace(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showTrace]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  function handle(e: StreamEvent) {
    switch (e.type) {
      case "meta":
        setProvider(e.provider);
        break;
      case "trace":
        setRows((r) => [...r, { ...e.entry, kind: "mcp" }]);
        setStatus(`Swiggy: ${e.entry.tool}…`);
        break;
      case "agent_tool":
        setRows((r) => [...r, { kind: "agent", name: e.name, args: e.args, at: Date.now() }]);
        break;
      case "options":
        setMsgs((m) => [...m, { role: "options", options: e.options, note: e.note }]);
        break;
      case "cart":
        setCart(e.cart);
        break;
      case "text":
        setMsgs((m) => [...m, { role: "buddy", text: e.text }]);
        break;
      case "error":
        setMsgs((m) => [...m, { role: "error", text: e.message, needsLogin: e.needsLogin }]);
        break;
    }
  }

  async function send(text: string) {
    if (!text.trim() || busy || !sessionId) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    setStatus("Thinking…");
    try {
      const res = await fetch("/api/buddy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, text }),
      });
      if (!res.ok || !res.body) throw new Error(`Server error ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (line) handle(JSON.parse(line.slice(6)) as StreamEvent);
        }
      }
    } catch (err) {
      setMsgs((m) => [...m, { role: "error", text: err instanceof Error ? err.message : String(err) }]);
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function restart() {
    if (busy) return;
    await fetch("/api/buddy/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }) });
    setSessionId(newId());
    setMsgs([{ role: "buddy", text: "Fresh start. What are you in the mood for?" }]);
    setRows([]);
  }

  const addOption = (o: DishOption) => send(`Add ${o.name} from ${o.restaurantName} (${o.optionId}) to my ${slot?.label ?? ""} drop`);
  const dropFee = slot?.feeIfYouJoin ?? null;

  return (
    <>
      <main className="page buddy">
        <header className="row between">
          <div>
            <a href="/" className="small">‹ Home</a>
            <h1>Drop Buddy</h1>
            <p className="muted small">
              {slot ? `${slot.label} drop · closes ${slot.cutoffLabel} · ${slot.minutesToCutoff} min left` : "No drop open right now"}
            </p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {demoMode && <span className="pill fix">DEMO</span>}
            <button className="btn ghost small-btn" onClick={restart} disabled={busy}>New chat</button>
          </div>
        </header>

        {slot && (
          <section className="card">
            <FeeMeter slot={slot} />
          </section>
        )}

        <section className="chat">
          {msgs.map((m, i) => {
            if (m.role === "user") return <div key={i} className="bubble user">{m.text}</div>;
            if (m.role === "buddy") return <div key={i} className="bubble buddy">{m.text}</div>;
            if (m.role === "error")
              return (
                <div key={i} className="bubble error">
                  {m.text} {m.needsLogin && <a href="/dev">Open setup →</a>}
                </div>
              );
            return (
              <div key={i} className="options">
                {m.note && <p className="muted small">{m.note}</p>}
                {m.options.map((o) => (
                  <div key={o.optionId} className="dish card">
                    <div className="row between" style={{ alignItems: "flex-start" }}>
                      <div>
                        <p className="dish-name">
                          <span className={`veg-dot ${o.isVeg === false ? "nonveg" : ""}`} /> {o.name}
                        </p>
                        <p className="muted small">{o.restaurantName}{o.rating ? ` · ★ ${o.rating}` : ""}</p>
                        {o.why && <p className="why small">{o.why}</p>}
                      </div>
                      <b>{o.price != null ? `Rs ${o.price}` : "—"}</b>
                    </div>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="pill ok">Makes {slot?.label ?? "the"} drop · {o.etaMinutes} min</span>
                      <button className="btn small-btn" disabled={busy} onClick={() => addOption(o)}>Add to drop</button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {busy && <div className="bubble buddy muted">{status || "…"}</div>}
          <div ref={endRef} />
        </section>

        {cart && cart.items.length > 0 && (
          <section className="card cart">
            <div className="row between">
              <h3>Your drop cart · {cart.restaurantName ?? ""}</h3>
              {cart.simulated && <span className="pill sim">demo cart</span>}
            </div>
            {cart.items.map((i) => (
              <div key={i.menuItemId} className="row between small" style={{ marginTop: 4 }}>
                <span>{i.quantity} × {i.name}</span>
                <span>{i.total != null ? `Rs ${i.total}` : ""}</span>
              </div>
            ))}
            {cart.couponDiscount > 0 && (
              <div className="row between small" style={{ color: "var(--green)", marginTop: 4 }}>
                <span>Coupon {cart.couponCode}</span>
                <span>− Rs {cart.couponDiscount}</span>
              </div>
            )}
            <div className="fee-compare small">
              <div>
                <p className="muted">Order alone now</p>
                <b>{cart.deliveryCharge != null ? `Rs ${cart.deliveryCharge}` : "~Rs 30–45 (est.)"}</b>
                <p className="muted">delivery, from Swiggy cart</p>
              </div>
              <div className="drop">
                <p className="muted">Join {slot?.label} drop</p>
                <b>{dropFee === 0 ? "FREE" : `Rs ${dropFee}`}</b>
                <p className="muted">delivery · simulated</p>
              </div>
            </div>
            {slot && (
              <a className="btn join-cta" href={`/checkout?slot=${slot.id}`}>
                Review &amp; join the {slot.label} drop ›
              </a>
            )}
          </section>
        )}

        {msgs.length <= 1 && (
          <div className="chips">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)} disabled={busy || !sessionId}>{s}</button>
            ))}
          </div>
        )}

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="spicy, under ₹150, for the 8:45 drop…" disabled={busy} />
          <button className="btn" disabled={busy || !input.trim()}>Send</button>
        </form>

        {!showTrace && (
          <button className="btn secondary trace-toggle" onClick={() => setShowTrace(true)}>
            Show MCP trace ({rows.filter((r) => r.kind === "mcp").length})
          </button>
        )}
      </main>

      {showTrace && <div className="trace-backdrop" onClick={() => setShowTrace(false)} />}
      <aside className={`trace-panel ${showTrace ? "open" : ""}`}>
        <TracePanel rows={rows} provider={provider} onClose={() => setShowTrace(false)} />
      </aside>
    </>
  );
}
