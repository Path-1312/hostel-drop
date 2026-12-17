"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { FoodImage, Rating, Screen, Skeleton, useToast } from "@/components/ui/bits";
import BottomNav from "@/components/app/BottomNav";
import { useMe } from "@/components/stage/me";
import { usePoll } from "@/components/usePoll";
import type { Restaurant } from "@/lib/restaurants";
import type { SlotView } from "@/lib/store";

type Home = { nextSlot: SlotView | null; verified: boolean };

const MIND: [string, string][] = [
  ["Biryani", "biryani"],
  ["Thali", "veg thali"],
  ["Rolls", "paneer roll"],
  ["Dosa", "masala dosa"],
  ["Noodles", "schezwan"],
  ["Pizza", "pizza"],
  ["Paneer", "chilli paneer"],
  ["Momos", "momos"],
  ["Burger", "burger"],
];

const STATUS_TEXT: Record<string, string> = {
  open: "Joined · waiting for cut-off",
  batched: "Batched with your hostel",
  cooking: "Kitchens are cooking",
  picked: "Rider on the way",
  arriving: "At your hostel now",
};

/** S0: the Swiggy app home. Hostel Drop appears here as a new mode, only for verified students. */
export default function SwiggyHome() {
  const router = useRouter();
  const { me } = useMe();
  const { toast, toastNode } = useToast();
  const { data: home } = usePoll<Home>("/api/home", 2500);
  const [rests, setRests] = useState<Restaurant[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/restaurants")
      .then((r) => r.json())
      .then((j) => {
        setRests(j.restaurants ?? []);
        if (j.error && !j.restaurants?.length) setErr(j.error);
      })
      .catch((e) => setErr(String(e)));
  }, []);

  const verified = !!me?.profile.verified;
  const slot = home?.nextSlot;
  const active = me?.activeOrder;

  return (
    <Screen className="top-tint" footer={<BottomNav active="home" onSoon={toast} />}>
      <div className="s0-head">
        <div className="addr">
          <Icon name="pin" size={22} style={{ color: "var(--orange)" }} />
          <div className="addr-text">
            <div className="addr-tag">
              {verified && me ? `${me.hostel.name} Hostel` : "IIT Gandhinagar"} <Icon name="down" size={18} stroke={2.6} />
            </div>
            <div className="addr-line">
              {verified && me ? `${me.hostel.dropPoint} · ` : ""}IIT Gandhinagar, Palaj, Gandhinagar, Gujarat
            </div>
          </div>
          <button className="avatar-btn" aria-label="Account" onClick={() => toast("Account isn't part of this prototype")}>
            {me?.profile.name?.[0] ?? "K"}
          </button>
        </div>
        <button className="searchbar" style={{ width: "100%", textAlign: "left" }} onClick={() => (verified ? router.push("/buddy") : toast("Search isn't part of this prototype"))}>
          <Icon name="search" size={20} />
          <span>Search for &lsquo;Biryani&rsquo;</span>
          <i className="sb-div" />
          <Icon name="mic" size={20} style={{ color: "var(--orange)" }} />
        </button>
      </div>

      <div className="biz-tiles">
        <button className="biz-tile" onClick={() => toast("Instant delivery works as it does today")} style={{ textAlign: "left" }}>
          <b>FOOD DELIVERY</b>
          <small>From restaurants</small>
          <span className="bt-off">UP TO 60% OFF</span>
          <FoodImage name="biryani" className="bt-img" />
        </button>
        <button className="biz-tile" onClick={() => toast("Instamart isn't part of this prototype")} style={{ textAlign: "left" }}>
          <b>INSTAMART</b>
          <small>Groceries in mins</small>
          <span className="bt-off" style={{ background: "#e8f7ef", color: "#128a5c" }}>
            FREE DELIVERY
          </span>
          <span className="bt-img" style={{ background: "#e2f5ea", display: "grid", placeItems: "center", color: "#1ba672" }}>
            <Icon name="bag" size={34} stroke={1.8} />
          </span>
        </button>
        <button className="biz-tile" onClick={() => toast("Dineout isn't part of this prototype")} style={{ textAlign: "left" }}>
          <b>DINEOUT</b>
          <small>Eat out & save</small>
          <span className="bt-off" style={{ background: "#efeaff", color: "#5a40e0" }}>
            UP TO 50% OFF
          </span>
          <span className="bt-img" style={{ background: "#efeaff", display: "grid", placeItems: "center", color: "#7b61ff" }}>
            <Icon name="utensils" size={32} stroke={1.8} />
          </span>
        </button>
      </div>

      {/* Hostel Drop entry: locked until Student Rewards verification */}
      {!me ? (
        <div style={{ margin: "14px 16px 0" }}>
          <Skeleton h={150} r={20} />
        </div>
      ) : !verified ? (
        <Link href="/verify" className="hd-banner">
          <div className="hb-kicker">
            <Icon name="sparkles" size={14} /> New for students
          </div>
          <h3>Hostel Drop: real meals, ₹0–15 delivery</h3>
          <p>Order with your hostel for one slot tonight. One rider, one hand-off at your hostel.</p>
          <span className="hb-cta">
            <Icon name="shield" size={16} /> Unlock with Student Rewards
          </span>
          <FoodImage name="thali" className="hb-img" />
        </Link>
      ) : active ? (
        <Link href={`/order/${active.id}`} className="hd-banner">
          <div className="hb-kicker">
            <Icon name="box" size={14} /> Your {active.slotLabel} Drop
          </div>
          <h3>{STATUS_TEXT[active.status] ?? "On its way"}</h3>
          <p>
            Hand-off at {me.hostel.dropPoint} · OTP {active.otp}
          </p>
          <span className="hb-cta">
            Track your Drop <Icon name="right" size={16} stroke={2.6} />
          </span>
          <FoodImage name="thali" className="hb-img" />
        </Link>
      ) : (
        <Link href="/drop" className="hd-banner">
          <div className="hb-kicker">
            <Icon name="building" size={14} /> Hostel Drop · {me.hostel.name}
          </div>
          <h3>{slot ? `${slot.label} Drop is open` : "No Drop open right now"}</h3>
          <p>
            {slot
              ? `${slot.ordersInSlot} from your hostel joined · ${slot.fee === 0 ? "FREE" : `₹${slot.fee}`} delivery · closes ${slot.cutoffLabel}`
              : "See tonight's Drop slots"}
          </p>
          <span className="hb-cta">
            Open Hostel Drop <Icon name="right" size={16} stroke={2.6} />
          </span>
          <FoodImage name="thali" className="hb-img" />
        </Link>
      )}

      <div className="section">
        <div className="section-title">
          <h2>What&apos;s on your mind?</h2>
        </div>
      </div>
      <div className="mind-row">
        {MIND.map(([label, q]) => (
          <button
            key={label}
            className="mind"
            style={{ border: 0, background: "none", padding: 0 }}
            onClick={() => (verified ? router.push(`/buddy?q=${encodeURIComponent(`${q} under 200`)}`) : toast("Unlock Hostel Drop to try this"))}
          >
            <FoodImage name={q} hint={label} />
            {label}
          </button>
        ))}
      </div>

      <div className="section" style={{ paddingTop: 22 }}>
        <div className="section-title">
          <div>
            <h2>Restaurants near you</h2>
            <p>Live from Swiggy · delivering to IIT Gandhinagar</p>
          </div>
        </div>
      </div>
      {!rests && !err && (
        <div style={{ padding: "0 16px", display: "grid", gap: 18 }}>
          <Skeleton h={184} r={22} />
          <Skeleton h={184} r={22} />
        </div>
      )}
      {err && (
        <div className="err-box">
          {err} {/sign in/i.test(err) && <a href="/dev">Connect Swiggy</a>}
        </div>
      )}
      {rests?.slice(0, 8).map((r) => (
        <Link key={r.id} href={`/restaurant/${r.id}`} className="rest-card">
          <FoodImage imageUrl={r.imageUrl} name={r.cuisines.join(" ")} hint={r.name} className="rc-img" width={600}>
            {r.offer && <span className="rc-offer">{r.offer}</span>}
            {verified && r.makesSlot && (
              <span className="rc-tag pill dark">
                <Icon name="building" size={12} /> In tonight&apos;s Drop
              </span>
            )}
          </FoodImage>
          <div className="rc-body">
            <h3>{r.name}</h3>
            <div className="rc-meta">
              <Rating value={r.rating} />
              {r.etaMinutes != null && (
                <>
                  <span className="dot-sep">•</span>
                  {r.etaRange ?? `${r.etaMinutes} mins`}
                </>
              )}
            </div>
            <div className="rc-sub">
              {r.cuisines.slice(0, 3).join(", ")}
              {r.area ? ` · ${r.area}` : ""}
              {r.distanceKm != null ? ` · ${r.distanceKm.toFixed(1)} km` : ""}
            </div>
          </div>
        </Link>
      ))}
      <div className="footnote">Prices, restaurants and delivery times from Swiggy&apos;s Food MCP.</div>
      {toastNode}
    </Screen>
  );
}
