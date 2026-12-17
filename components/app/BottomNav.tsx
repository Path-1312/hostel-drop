"use client";

import Link from "next/link";
import Icon from "@/components/ui/Icon";
import { useMe } from "@/components/stage/me";

/** Swiggy-style bottom navigation. Hostel Drop is the new tab; the rest aren't in this prototype. */
export default function BottomNav({ active, onSoon }: { active: "home" | "drop"; onSoon: (msg: string) => void }) {
  const { me } = useMe();
  const dropHref = me?.profile.verified ? "/drop" : "/verify";
  return (
    <nav className="bottom-nav">
      <Link href="/" className={active === "home" ? "on" : ""}>
        <Icon name="home" size={22} />
        Swiggy
      </Link>
      <button onClick={() => onSoon("Instant food delivery works as it does today")}>
        <Icon name="bowl" size={22} />
        Food
      </button>
      <Link href={dropHref} className={active === "drop" ? "on" : ""}>
        <span className="nav-new">NEW</span>
        <Icon name="building" size={22} />
        Hostel Drop
      </Link>
      <button onClick={() => onSoon("Instamart isn't part of this prototype")}>
        <Icon name="bag" size={22} />
        Instamart
      </button>
      <button onClick={() => onSoon("Reorder isn't part of this prototype")}>
        <Icon name="refresh" size={22} />
        Reorder
      </button>
    </nav>
  );
}
