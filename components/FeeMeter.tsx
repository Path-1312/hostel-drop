const FREE_AT = 15;

interface MeterSlot {
  label: string;
  ordersInSlot: number;
  fee: number;
  toFree: number;
}

/** Fill meter: Rs 30 -> Rs 15 at 5 orders -> free at 15 (deck slide 2). */
export default function FeeMeter({ slot, highlight }: { slot: MeterSlot; highlight?: boolean }) {
  const pct = Math.min(100, (slot.ordersInSlot / FREE_AT) * 100);
  return (
    <div className={`meter ${highlight ? "pulse" : ""}`}>
      <div className="row between">
        <span className="small">
          <b>{slot.ordersInSlot}/{FREE_AT}</b> in the {slot.label} drop
        </span>
        <span className="pill sim">Simulated for pilot</span>
      </div>
      <div className="meter-bar" aria-label={`${slot.ordersInSlot} of ${FREE_AT} orders`}>
        <div className={`meter-fill ${slot.fee === 0 ? "full" : ""}`} style={{ width: `${pct}%` }} />
        <span className="meter-tick" style={{ left: `${(5 / FREE_AT) * 100}%` }} />
      </div>
      <p className="small">
        {slot.fee === 0 ? (
          <b style={{ color: "var(--green)" }}>Delivery FREE: the drop is full 🎉</b>
        ) : (
          <>
            Delivery now <b>Rs {slot.fee}</b> · {slot.toFree} more = <b style={{ color: "var(--green)" }}>FREE</b>
          </>
        )}
      </p>
    </div>
  );
}
