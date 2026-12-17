"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMe } from "./me";
import type { Push } from "@/lib/store";

/** Phone-style notification that slides down inside the frame. Each push shows once per demo run. */
export default function PushBanner() {
  const { me } = useMe();
  const router = useRouter();
  const [shown, setShown] = useState<Push | null>(null);
  const [leaving, setLeaving] = useState(false);
  const seen = useRef<string>("");

  useEffect(() => {
    const p = me?.push;
    if (!p || !me) return;
    const key = `${me.epoch}:${p.id}`;
    if (seen.current === key) return;
    const stored = sessionStorage.getItem("hd-push-seen");
    if (stored === key) {
      seen.current = key;
      return;
    }
    seen.current = key;
    sessionStorage.setItem("hd-push-seen", key);
    setLeaving(false);
    setShown(p);
  }, [me]);

  useEffect(() => {
    if (!shown) return;
    const t1 = setTimeout(() => setLeaving(true), 6500);
    const t2 = setTimeout(() => setShown(null), 6900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      className={`push ${leaving ? "out" : ""}`}
      onClick={() => {
        setShown(null);
        router.push(shown.href);
      }}
      role="alert"
    >
      <div className="push-icon">S</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="push-app">
          <span>Swiggy</span>
          <span>now</span>
        </div>
        <div className="push-title">{shown.title}</div>
        <div className="push-body">{shown.body}</div>
      </div>
    </div>
  );
}
