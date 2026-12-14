"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Fetch JSON now, every `ms`, and whenever the demo bar changes the clock ("hd:refresh"). */
export function usePoll<T>(url: string | null, ms = 2000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json();
      if (!alive.current) return;
      if (!r.ok) setError(j.error ?? `Error ${r.status}`);
      else setError(null);
      setData(j);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    load();
    const t = setInterval(load, ms);
    const onRefresh = () => load();
    window.addEventListener("hd:refresh", onRefresh);
    return () => {
      alive.current = false;
      clearInterval(t);
      window.removeEventListener("hd:refresh", onRefresh);
    };
  }, [load, ms]);

  return { data, error, reload: load };
}

export const refreshAll = () => window.dispatchEvent(new Event("hd:refresh"));

export function readQuery(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}
