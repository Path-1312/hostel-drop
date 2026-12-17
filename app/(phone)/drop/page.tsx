"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Avatars, CartBar, FillMeter, FoodImage, Rating, Screen, Skeleton, TopBar, VegMark, rs, useToast } from "@/components/ui/bits";
import BottomNav from "@/components/app/BottomNav";
import { usePoll, refreshAll } from "@/components/usePoll";
import { useMe } from "@/components/stage/me";
import type { SlotView } from "@/lib/store";
import type { SlotDish } from "@/lib/agent/dishes";
import type { Restaurant } from "@/lib/restaurants";
import type { CartView } from "@/lib/swiggy/normalize";

type Home = {
  hostel: { id: string; name: string; dropPoint: string };
  mess: {
    hostelName: string;
    items: string[];
    avgRating: number;
    ratingCount: number;
    myRating: number | null;
    forecast: { rounded: number; openExtraSlot: boolean; preAlertKitchens: boolean };
  };
  nextSlot: SlotView | null;
  slots: SlotView[];
  activeOrder: { id: string; slotLabel: string; status: string; otp: string } | null;
};

const FACES: [number, string, string][] = [
  [1, "😖", "Awful"],
  [2, "😕", "Meh"],
  [3, "😐", "Okay"],
  [4, "🙂", "Good"],
  [5, "😋", "Loved it"],
];

const STATUS_TEXT: Record<string, string> = {
  open: "You're in · waiting for cut-off",
  batched: "Batched with your hostel",
  cooking: "Kitchens are cooking",
  picked: "Rider on the way",
  arriving: "At your hostel now",
};

/** S2: Hostel Drop home. Tonight's Drop and fill meter, Mess Pulse, Drop Buddy, kitchens that make the slot. */
export default function DropHome() {
  const router = useRouter();
  const { me } = useMe();
  const { toast, toastNode } = useToast();
  const { data: home } = usePoll<Home>("/api/home", 1500);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [picks, setPicks] = useState<SlotDish[] | null>(null);
  const [picksErr, setPicksErr] = useState<string | null>(null);
  const [rests, setRests] = useState<Restaurant[] | null>(null);
  const [restErr, setRestErr] = useState<string | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [rated, setRated] = useState(false);
  const [rating, setRating] = useState(false);
  const kitchensRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (me && !me.profile.verified) router.replace("/verify");
  }, [me, router]);

  const slot = home?.slots.find((s) => s.id === slotId) ?? home?.nextSlot ?? null;

  useEffect(() => {
    fetch("/api/restaurants?scope=drop")
      .then((r) => r.json())
      .then((j) => {
        setRests(j.restaurants ?? []);
        if (!j.restaurants?.length) setRestErr(j.error ?? "No kitchens make this slot right now.");
      })
      .catch((e) => setRestErr(String(e)));
    fetch("/api/cart")
      .then((r) => r.json())
      .then((j) => setCart(j.cart ?? null))
      .catch(() => {});
  }, []);

  const pickSlot = home?.nextSlot?.id;
  useEffect(() => {
    if (!pickSlot) return;
    fetch(`/api/home/picks?slot=${pickSlot}`)
      .then((r) => r.json())
      .then((j) => {
        setPicks(j.picks ?? []);
        setPicksErr(j.picks?.length ? null : (j.error ?? null));
      })
      .catch((e) => setPicksErr(String(e)));
  }, [pickSlot]);

  async function rate(stars: number) {
    if (rating) return;
    setRating(true);
    try {
      await fetch("/api/mess/rate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stars }) });
      setRated(true);
      refreshAll();
    } finally {
      setRating(false);
    }
  }

  if (!home || !me) {
    return (
      <Screen className="top-dark">
        <div className="hd-top" style={{ height: 330 }} />
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <Skeleton h={140} r={20} />
          <Skeleton h={100} r={20} />
        </div>
      </Screen>
    );
  }

  const mess = home.mess;
  const extra = home.slots.find((s) => s.extra);
  const active = home.activeOrder;
  const joinedThis = !!slot && slot.myOrderIds.length > 0;
  const cartCount = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;

  return (
    <Screen
      className="top-dark"
      footer={
        <>
          {slot?.status === "open" && !joinedThis && cartCount > 0 && (
            <CartBar
              count={cartCount}
              total={cart?.itemTotal ?? null}
              sub={`Join the ${slot.label} Drop · ${slot.feeIfYouJoin === 0 ? "FREE" : rs(slot.feeIfYouJoin)} delivery`}
              href={`/cart?slot=${slot.id}`}
            />
          )}
          <BottomNav active="drop" onSoon={toast} />
        </>
      }
    >
      <div className="hd-top">
        <TopBar
          backHref="/"
          title={<h1>Hostel Drop</h1>}
          sub={`${home.hostel.name} · IIT Gandhinagar`}
          right={
            <button className="icon-btn soft" aria-label="How it works" onClick={() => toast("₹30 → ₹15 at 5 orders → FREE at 15. Everyone pays the final fee.")}>
              <Icon name="info" size={20} />
            </button>
          }
        />

        {slot ? (
          <div className="slot-hero">
            <div className="sh-kicker">
              <Icon name="clock" size={14} /> {slot.meal === "late_night" ? "Late-night" : slot.meal === "lunch" ? "Lunch" : "Dinner"} Drop ·{" "}
              {slot.hostelNames.join(" & ")}
            </div>
            <div className="sh-time">
              <h2>{slot.label}</h2>
              <span>{slot.status === "open" ? `order by ${slot.cutoffLabel}` : slot.status === "done" ? "delivered" : "on its way"}</span>
            </div>
            {slot.status === "open" && (
              <span className={`sh-count ${slot.minutesToCutoff <= 10 ? "urgent" : ""}`}>
                <Icon name="zap" size={13} /> Closes in {slot.minutesToCutoff} min
              </span>
            )}
            <div className="sh-fill">
              <div className="sh-fill-top">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Avatars count={slot.ordersInSlot} />
                  <b>
                    {slot.ordersInSlot} joined{slot.toFree > 0 && slot.status === "open" ? ` · ${slot.toFree} more for FREE` : ""}
                  </b>
                </div>
                <div className="sh-fee">
                  <small>Delivery</small>
                  {slot.fee === 0 ? (
                    <strong className="free">
                      <s>₹30</s>FREE
                    </strong>
                  ) : (
                    <strong>
                      {slot.fee < 30 && <s>₹30</s>}₹{slot.fee}
                    </strong>
                  )}
                </div>
              </div>
              <FillMeter orders={slot.ordersInSlot} />
            </div>
            {slot.status === "open" && !joinedThis ? (
              <div className="sh-cta">
                <Link href="/buddy" className="btn">
                  <Icon name="sparkles" size={18} /> Ask Drop Buddy
                </Link>
                <button className="btn ghost" onClick={() => kitchensRef.current?.scrollIntoView({ behavior: "smooth" })}>
                  Browse kitchens
                </button>
              </div>
            ) : null}
            <div className="sh-spot">
              <Icon name="pin" size={14} /> Hand-off at {home.hostel.dropPoint} · one rider for the whole Drop
            </div>
          </div>
        ) : (
          <div className="slot-hero">
            <h2 style={{ color: "#fff", fontSize: 24 }}>No Drop open right now</h2>
            <p style={{ color: "#cdbfb5", marginTop: 6 }}>The next one shows here when it opens.</p>
          </div>
        )}
      </div>

      {active && (
        <Link href={`/order/${active.id}`} className="active-order">
          <span className="ao-icon">
            <Icon name="box" size={22} />
          </span>
          <div>
            <b>Your {active.slotLabel} Drop</b>
            <p>{STATUS_TEXT[active.status] ?? "On its way"}</p>
          </div>
          <div className="ao-otp">
            <small>OTP</small>
            <strong>{active.otp}</strong>
          </div>
        </Link>
      )}

      <div className="slot-strip" role="tablist" aria-label="Today's Drops">
        {home.slots.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.id === slot?.id}
            className={`slot-chip ${s.id === slot?.id ? "on" : ""} ${s.status === "done" ? "done" : ""}`}
            onClick={() => setSlotId(s.id)}
          >
            {s.extra && <span className="sc-new">NEW</span>}
            <b>{s.label}</b>
            <small>
              {s.status === "done"
                ? "Delivered"
                : s.status === "open"
                  ? `${s.ordersInSlot} in · ${s.fee === 0 ? "FREE" : `₹${s.fee}`}`
                  : "On its way"}
            </small>
          </button>
        ))}
      </div>

      {/* Mess Pulse */}
      <div className="mess-card">
        <div className="mc-head">
          <span className="mc-icon">
            <Icon name="bowl" size={22} />
          </span>
          <div style={{ flex: 1 }}>
            <h3>Mess Pulse · tonight at {mess.hostelName}</h3>
            <p className="mc-sub">
              Rated {mess.avgRating.toFixed(1)}★ by {mess.ratingCount} {mess.ratingCount === 1 ? "student" : "students"}
            </p>
          </div>
        </div>
        <div className="mc-menu">
          {mess.items.map((i) => (
            <span key={i}>{i}</span>
          ))}
        </div>
        <p className="mc-ask">{mess.myRating ? "Your rating" : "How's dinner looking?"}</p>
        <div className="faces">
          {FACES.map(([n, face, label]) => (
            <button key={n} className={`face ${mess.myRating === n ? "sel" : ""}`} onClick={() => rate(n)} disabled={rating}>
              <span>{face}</span>
              {label}
            </button>
          ))}
        </div>
        {(rated || mess.myRating) && (
          <>
            <div className="mc-stats">
              <div>
                <strong>{mess.avgRating.toFixed(1)}★</strong>
                <small>{mess.hostelName} average</small>
              </div>
              <div>
                <strong>~{mess.forecast.rounded}</strong>
                <small>likely to skip the mess</small>
              </div>
              <div>
                <strong>{home.slots.filter((s) => s.status === "open").length}</strong>
                <small>Drops still open</small>
              </div>
            </div>
            {mess.forecast.openExtraSlot && extra ? (
              <div className="mc-result">
                <Icon name="sparkles" size={20} style={{ color: "var(--orange-deep)", flex: "none" }} />
                <p>
                  <b>Lots of {mess.hostelName} is skipping dinner.</b> We&apos;ve opened an extra <b>{extra.label} Drop</b> and told nearby kitchens to expect you.
                </p>
              </div>
            ) : (
              <div className="mc-result">
                <Icon name="check" size={20} style={{ color: "var(--green-deep)", flex: "none" }} />
                <p>Thanks! Your rating helps kitchens cook for the right number of students.</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Drop Buddy */}
      {slot?.status === "open" && (
        <Link href="/buddy" className="buddy-entry">
          <div className="be-head">
            <span className="be-icon">
              <Icon name="sparkles" size={22} />
            </span>
            <div>
              <h3>Drop Buddy</h3>
              <p>Tell it your craving and budget. It only picks food that makes the {slot.label} Drop.</p>
            </div>
          </div>
          <div className="be-input">
            <span>&ldquo;spicy, under ₹150&rdquo;</span>
            <Icon name="send" size={18} style={{ color: "var(--agent)" }} />
          </div>
        </Link>
      )}

      {/* Picks */}
      {home.nextSlot && (
        <>
          <div className="section" style={{ paddingTop: 24 }}>
            <div className="section-title">
              <div>
                <h2>Ready for {home.nextSlot.label}</h2>
                <p>Real meals that make the Drop, at student prices</p>
              </div>
            </div>
          </div>
          <div className="dish-lane">
            {!picks && !picksErr && [0, 1, 2].map((i) => <Skeleton key={i} h={200} w={150} r={18} style={{ flex: "none" }} />)}
            {picks?.map((p) => (
              <Link key={p.menuItemId} href={`/restaurant/${p.restaurantId}?dish=${p.menuItemId}`} className="dish-tile">
                <FoodImage imageUrl={p.imageUrl} name={p.name} hint={p.restaurantName}>
                  {p.etaMinutes != null && <span className="dt-eta">{p.etaMinutes} min</span>}
                </FoodImage>
                <h4>{p.name}</h4>
                <div className="dt-sub">{p.restaurantName}</div>
                <div className="dt-price">
                  <VegMark veg={p.isVeg} /> {rs(p.price)}
                </div>
              </Link>
            ))}
          </div>
          {picksErr && !picks?.length && <div className="err-box">{picksErr}</div>}
        </>
      )}

      {/* Kitchens */}
      <div ref={kitchensRef} className="section" style={{ paddingTop: 26 }}>
        <div className="section-title">
          <div>
            <h2>Kitchens in the {home.nextSlot?.label ?? ""} Drop</h2>
            <p>These deliver to IIT Gandhinagar in 45 min or less</p>
          </div>
        </div>
      </div>
      {!rests && !restErr && (
        <div style={{ padding: "0 16px", display: "grid", gap: 16 }}>
          <Skeleton h={132} r={16} />
          <Skeleton h={132} r={16} />
        </div>
      )}
      {restErr && (
        <div className="err-box">
          {restErr} {/sign in/i.test(restErr) && <a href="/dev">Connect Swiggy</a>}
        </div>
      )}
      {rests?.slice(0, 10).map((r) => (
        <Link key={r.id} href={`/restaurant/${r.id}`} className="rest-row">
          <FoodImage imageUrl={r.imageUrl} name={r.cuisines.join(" ")} hint={r.name} className="rr-img">
            {r.offer && <span className="rr-offer">{r.offer}</span>}
          </FoodImage>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3>{r.name}</h3>
            <div className="rr-meta">
              <Rating value={r.rating} />
              {r.etaMinutes != null && (
                <>
                  <span className="dot-sep">•</span>
                  {r.etaMinutes} mins
                </>
              )}
            </div>
            <div className="rr-sub">{r.cuisines.slice(0, 3).join(", ")}</div>
            <div className="rr-sub">{[r.area, r.costForTwo].filter(Boolean).join(" · ")}</div>
            <div className="rr-badge">
              <span className="pill dark">
                <Icon name="building" size={11} /> Cooks to {home.nextSlot?.label ?? "the Drop"}
              </span>
            </div>
          </div>
        </Link>
      ))}

      <div className="hiw">
        <h3>How Hostel Drop works</h3>
        <div className="how" style={{ marginTop: 0 }}>
          <div className="how-step">
            <span className="hs-n">1</span>
            <div>
              <b>Order before cut-off</b>
              <p>From any kitchen that can make the slot.</p>
            </div>
          </div>
          <div className="how-step">
            <span className="hs-n">2</span>
            <div>
              <b>Your hostel fills the Drop</b>
              <p>Delivery falls to ₹15, then FREE. If it falls after you join, you get the difference back.</p>
            </div>
          </div>
          <div className="how-step">
            <span className="hs-n">3</span>
            <div>
              <b>One rider, one hand-off</b>
              <p>Kitchens cook to the slot, the rider brings every bag to your hostel entrance.</p>
            </div>
          </div>
        </div>
      </div>
      <div className="footnote">Instant delivery stays as it is. Drops are the cheaper scheduled option.</div>
      {toastNode}
    </Screen>
  );
}
