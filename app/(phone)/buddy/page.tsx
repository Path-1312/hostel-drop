"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { CartBar, FillMeter, FoodImage, Screen, TopBar, VegMark, rs } from "@/components/ui/bits";
import { usePoll, readQuery } from "@/components/usePoll";
import type { SlotView } from "@/lib/store";
import type { DishOption } from "@/lib/agent/session";
import type { CartView } from "@/lib/swiggy/normalize";
import type { StreamEvent } from "@/lib/agent/run";

type Msg =
  | { role: "user"; text: string }
  | { role: "buddy"; text: string }
  | { role: "options"; options: DishOption[]; note?: string }
  | { role: "error"; text: string; needsLogin?: boolean };

// The three prompts the team tests and films
const SUGGESTIONS = [
  "Something spicy under ₹150",
  "Light and veg, under ₹120",
  "Biryani for me and my roommate, ₹300 total",
];

const WORKING: Record<string, string> = {
  search_menu: "Searching Swiggy menus near your hostel",
  search_restaurants: "Checking which kitchens make the Drop",
  update_food_cart: "Adding it to your Swiggy cart",
  get_food_cart: "Checking your cart",
  fetch_food_coupons: "Looking for a coupon",
  apply_food_coupon: "Applying the best coupon",
  flush_food_cart: "Clearing your cart",
};

function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `s${Date.now()}${Math.random().toString(36).slice(2)}`;
  }
}

/** S4: Drop Buddy, an AI agent over Swiggy Food MCP that builds a cart within budget for the Drop. */
export default function BuddyPage() {
  const [sessionId, setSessionId] = useState("");
  const { data: slotData } = usePoll<{ slot: SlotView | null }>("/api/slots", 2000);
  const slot = slotData?.slot ?? null;
  const [autoAsk, setAutoAsk] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSessionId(newId());
    const q = readQuery("q");
    if (q) {
      setAutoAsk(q);
      window.history.replaceState(null, "", "/buddy");
    }
    fetch("/api/cart")
      .then((r) => r.json())
      .then((j) => setCart(j.cart ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (autoAsk && sessionId) {
      setAutoAsk(null);
      send(autoAsk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAsk, sessionId]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, status]);

  function handle(e: StreamEvent) {
    switch (e.type) {
      case "trace":
        setStatus(WORKING[e.entry.tool] ?? "Working on it");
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
    setStatus("Thinking");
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
    setMsgs([]);
  }

  const inCart = (o: DishOption) => !!cart?.items.some((i) => i.menuItemId === o.menuItemId);
  const addOption = (o: DishOption) => send(`Add ${o.name} from ${o.restaurantName} (${o.optionId}) to my ${slot?.label ?? ""} drop`);
  const cartCount = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;
  // show the friendly line instead of the raw "(o3)" message the card sends
  const shown = (t: string) => t.replace(/\s*\(o\d+\)/, "").replace(/ to my .* drop$/i, "");

  return (
    <Screen
      bodyRef={bodyRef}
      header={
        <>
          <TopBar
            className="buddy-top"
            title={
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="bt-ava">
                  <Icon name="sparkles" size={18} />
                </span>
                <div>
                  <h1>Drop Buddy</h1>
                  <p style={{ fontSize: 12, color: "var(--muted)" }}>Your AI food assistant on Swiggy</p>
                </div>
              </div>
            }
            right={
              <button className="icon-btn soft" aria-label="New chat" onClick={restart} disabled={busy}>
                <Icon name="refresh" size={18} />
              </button>
            }
          />
          {slot && (
            <div className="buddy-slot">
              <Icon name="building" size={16} style={{ color: "var(--orange-deep)" }} />
              <span>
                <b>{slot.label} Drop</b> · {slot.ordersInSlot} in · {slot.fee === 0 ? "FREE" : `₹${slot.fee}`}
              </span>
              <div style={{ flex: 1, paddingTop: 2 }}>
                <div className="meter light">
                  <div className="meter-track">
                    <div className={`meter-fill ${slot.fee === 0 ? "full" : ""}`} style={{ width: `${Math.min(100, (slot.ordersInSlot / 15) * 100)}%` }} />
                  </div>
                </div>
              </div>
              <span style={{ color: slot.minutesToCutoff <= 10 ? "var(--red)" : "var(--muted)", fontWeight: 700 }}>
                {slot.status === "open" ? `${slot.minutesToCutoff}m left` : "closed"}
              </span>
            </div>
          )}
        </>
      }
      footer={
        <>
          {cartCount > 0 && slot?.status === "open" && (
            <CartBar
              count={cartCount}
              total={cart?.itemTotal ?? null}
              sub={`${cart?.restaurantName ?? ""} · join the ${slot.label} Drop`}
              href={`/cart?slot=${slot.id}`}
            />
          )}
          {msgs.length === 0 && (
            <div className="suggest">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} disabled={busy || !sessionId}>
                  <Icon name="sparkles" size={16} /> {s}
                </button>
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
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="What are you craving? Add a budget…" disabled={busy} />
            <button className="send" disabled={busy || !input.trim()} aria-label="Send">
              <Icon name="send" size={18} />
            </button>
          </form>
        </>
      }
    >
      {msgs.length === 0 && (
        <div className="buddy-intro">
          <div className="bi-ava">
            <Icon name="sparkles" size={30} />
          </div>
          <h2>Mess not working out tonight?</h2>
          <p>
            Tell me what you feel like and your budget. I&apos;ll only pick dishes from kitchens that make {slot ? `the ${slot.label} Drop` : "the Drop"}, then build your cart and find a coupon.
          </p>
          {slot && (
            <div style={{ marginTop: 18, textAlign: "left" }}>
              <FillMeter orders={slot.ordersInSlot} light />
            </div>
          )}
        </div>
      )}

      <div className="chat">
        {msgs.map((m, i) => {
          if (m.role === "user") return <div key={i} className="bubble user">{shown(m.text)}</div>;
          if (m.role === "buddy") return <div key={i} className="bubble buddy">{m.text}</div>;
          if (m.role === "error")
            return (
              <div key={i} className="bubble error">
                {m.text} {m.needsLogin && <a href="/dev" style={{ textDecoration: "underline" }}>Connect Swiggy</a>}
              </div>
            );
          return (
            <div key={i}>
              {m.note && <p className="opt-note">{m.note}</p>}
              <div className="opt-lane" style={{ marginTop: 8 }}>
                {m.options.map((o) => {
                  const added = inCart(o);
                  return (
                    <div key={o.optionId} className={`opt-card ${added ? "added" : ""}`}>
                      <FoodImage imageUrl={o.imageUrl} name={o.name} hint={o.restaurantName}>
                        <span className="oc-eta pill green">
                          <Icon name="clock" size={11} stroke={2.6} /> Makes {slot?.label ?? "the Drop"} · {o.etaMinutes} min
                        </span>
                      </FoodImage>
                      <div className="oc-body">
                        <h4>
                          <VegMark veg={o.isVeg} />
                          {o.name}
                        </h4>
                        <div className="oc-rest">
                          {o.restaurantName}
                          {o.rating ? ` · ★ ${o.rating}` : ""}
                        </div>
                        {o.why && (
                          <div className="oc-why">
                            <Icon name="sparkles" size={13} /> {o.why}
                          </div>
                        )}
                        <div className="oc-foot">
                          <b>{rs(o.price)}</b>
                          {added ? (
                            <span className="pill green" style={{ padding: "7px 10px", fontSize: 12 }}>
                              <Icon name="check" size={13} stroke={3} /> ADDED
                            </span>
                          ) : (
                            <button className="add-btn" disabled={busy || slot?.status !== "open"} onClick={() => addOption(o)}>
                              ADD
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {busy && (
          <div className="typing">
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
            {status}…
          </div>
        )}
      </div>
    </Screen>
  );
}
