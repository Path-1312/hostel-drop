"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Icon, { Star } from "./Icon";
import { foodImage } from "@/lib/images";

/** ₹149, ₹149.50 */
export function rs(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "₹–";
  const r = Math.round(n * 100) / 100;
  return `₹${Number.isInteger(r) ? r.toLocaleString("en-IN") : r.toFixed(2)}`;
}

// ---------- layout ----------

export function Screen({
  header,
  footer,
  children,
  sunken,
  bodyRef,
  className,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  sunken?: boolean;
  bodyRef?: React.Ref<HTMLDivElement>;
  className?: string;
}) {
  return (
    <div className={`scr ${sunken ? "sunken" : ""} ${className ?? ""}`}>
      {header}
      <div className="scr-body" ref={bodyRef}>
        {children}
      </div>
      {footer && <div className="scr-foot">{footer}</div>}
    </div>
  );
}

export function TopBar({
  title,
  sub,
  back = true,
  backHref,
  right,
  shadow,
  className,
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  back?: boolean;
  backHref?: string;
  right?: React.ReactNode;
  shadow?: boolean;
  className?: string;
}) {
  const router = useRouter();
  return (
    <div className={`topbar ${shadow ? "shadow" : ""} ${className ?? ""}`}>
      {back && (
        <button
          className="icon-btn"
          aria-label="Back"
          onClick={() => (backHref ? router.push(backHref) : window.history.length > 1 ? router.back() : router.push("/"))}
        >
          <Icon name="back" size={24} stroke={2.4} />
        </button>
      )}
      <div className="tb-title">
        {typeof title === "string" ? <h1>{title}</h1> : title}
        {sub && <p>{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Renders into the phone's overlay layer (sheets, toasts), so they stay inside the frame. */
export function PhonePortal({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById("phone-overlay")), []);
  return el ? createPortal(children, el) : null;
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <PhonePortal>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog">
        {children}
      </div>
    </PhonePortal>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  const node = msg ? (
    <PhonePortal>
      <div className="toast" role="status">
        <Icon name="info" size={18} />
        {msg}
      </div>
    </PhonePortal>
  ) : null;
  return { toast: setMsg, toastNode: node };
}

// ---------- food bits ----------

export function FoodImage({
  imageUrl,
  name,
  hint,
  width = 400,
  className,
  style,
  children,
}: {
  imageUrl?: string | null;
  name?: string | null;
  hint?: string | null;
  width?: number;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const primary = foodImage({ imageUrl, name, hint, width });
  const fallback = foodImage({ name, hint });
  const [src, setSrc] = useState(primary);
  useEffect(() => setSrc(primary), [primary]);
  return (
    <div className={`food-img ${className ?? ""}`} style={style}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name ?? ""}
          loading="lazy"
          onError={() => setSrc(src !== fallback ? fallback : null)}
        />
      ) : (
        <div className="ph">
          <Icon name="bowl" size={34} stroke={1.6} />
        </div>
      )}
      {children}
    </div>
  );
}

export function VegMark({ veg }: { veg: boolean | null | undefined }) {
  if (veg == null) return null;
  return <span className={`veg ${veg ? "" : "non"}`} aria-label={veg ? "Veg" : "Non-veg"} />;
}

export function Rating({ value, count }: { value: number | null | undefined; count?: string | null }) {
  if (!value) return null;
  return (
    <span className="rating">
      <span className={`rbadge ${value < 3.8 ? "low" : ""}`}>
        <Star size={10} color="#fff" />
      </span>
      {value.toFixed(1)}
      {count && <span style={{ fontWeight: 600, color: "var(--muted)" }}>({count})</span>}
    </span>
  );
}

export function Stars({ value, onRate, size = 26 }: { value: number | null | undefined; onRate?: (n: number) => void; size?: number }) {
  return (
    <div className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} className={value && n <= value ? "on" : ""} onClick={() => onRate?.(n)} aria-label={`${n} stars`}>
          <Star size={size} />
        </button>
      ))}
    </div>
  );
}

// ---------- Hostel Drop bits ----------

export const FREE_AT = 15;
export const DISCOUNT_AT = 5;

/** ₹30 → ₹15 at 5 orders → FREE at 15 (deck slide 2). */
export function FillMeter({ orders, light }: { orders: number; light?: boolean }) {
  const pct = Math.min(100, (orders / FREE_AT) * 100);
  const full = orders >= FREE_AT;
  return (
    <div className={`meter ${light ? "light" : ""}`}>
      <div className="meter-track" role="meter" aria-valuenow={orders} aria-valuemax={FREE_AT} aria-label={`${orders} of ${FREE_AT} orders`}>
        <div className={`meter-fill ${full ? "full" : ""}`} style={{ width: `${Math.max(4, pct)}%` }} />
        <span className="meter-tick" style={{ left: `${(DISCOUNT_AT / FREE_AT) * 100}%` }} />
      </div>
      <div className="meter-steps">
        <span className="reached" style={{ left: 0 }}>
          ₹30<small>to start</small>
        </span>
        <span className={orders >= DISCOUNT_AT ? "reached" : ""} style={{ left: `${(DISCOUNT_AT / FREE_AT) * 100}%` }}>
          ₹15<small>{DISCOUNT_AT} orders</small>
        </span>
        <span className={full ? "reached" : ""} style={{ left: "100%" }}>
          FREE<small>{FREE_AT} orders</small>
        </span>
      </div>
    </div>
  );
}

const AV_COLORS = ["#e2683c", "#3d8bfd", "#22a06b", "#a65fe0", "#e0a21b", "#e2456b", "#2bb3c0"];
const AV_NAMES = ["A", "D", "K", "I", "R", "M", "S", "V", "T", "N"];

export function Avatars({ count, light }: { count: number; light?: boolean }) {
  const n = Math.min(5, count);
  return (
    <span className={`avatars ${light ? "light" : ""}`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} style={{ background: AV_COLORS[i % AV_COLORS.length] }}>
          {AV_NAMES[i % AV_NAMES.length]}
        </span>
      ))}
    </span>
  );
}

export function CartBar({ count, total, sub, href }: { count: number; total: number | null; sub?: string; href: string }) {
  const router = useRouter();
  if (!count) return null;
  return (
    <button className="cart-bar" style={{ border: 0, width: "calc(100% - 24px)", textAlign: "left" }} onClick={() => router.push(href)}>
      <span>
        <b>
          {count} item{count > 1 ? "s" : ""} added{total != null ? ` · ${rs(total)}` : ""}
        </b>
        {sub && <small>{sub}</small>}
      </span>
      <span className="cb-cta">
        View cart <Icon name="right" size={18} stroke={2.6} />
      </span>
    </button>
  );
}

export function Skeleton({ h = 16, w = "100%", r = 12, style }: { h?: number; w?: number | string; r?: number; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r, ...style }} />;
}
