import type { SlotSnapshot } from "@/lib/slots";

const FREE_AT = 15;

/** Fill meter: Rs 30 -> Rs 15 at 5 orders -> free at 15 (deck slide 2). */
export default function FeeMeter({ slot }: { slot: SlotSnapshot }) {
  const pct = Math.min(100, (slot.ordersInSlot / FREE_AT) * 100);
  return (
    <div className="meter">
      <div className="row between">
        <span className="small">
          <b>{slot.ordersInSlot}/{FREE_AT}</b> in the {slot.label} drop
        </span>
        <span className="pill sim">Simulated for pilot</span>
      </div>
      <div className="meter-bar" aria-label={`${slot.ordersInSlot} of ${FREE_AT} orders`}>
        <div className="meter-fill" style={{ width: `${pct}%` }} />
        <span className="meter-tick" style={{ left: `${(5 / FREE_AT) * 100}%` }} />
      </div>
      <p className="small">
        {slot.fee === 0 ? (
          <b style={{ color: "var(--green)" }}>Free delivery unlocked 🎉</b>
        ) : (
          <>
            Delivery <b>Rs {slot.fee}</b> · {slot.toFree} more = <b style={{ color: "var(--green)" }}>FREE</b>
          </>
        )}
      </p>
    </div>
  );
}
