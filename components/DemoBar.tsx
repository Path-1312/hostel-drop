"use client";

import { useState } from "react";
import { usePoll, refreshAll } from "./usePoll";

type Clock = { label: string; speed: number; minutes: number };
const SPEEDS = [1, 15, 60];

/**
 * Demo clock controls. Slots, classmates joining and the delivery timeline follow this
 * clock (simulated for pilot). Starts paused at 7:30 PM; x15 = one demo minute every 4 s.
 */
export default function DemoBar() {
  const { data: clock, reload } = usePoll<Clock>("/api/demo/clock", 1000);
  const [speed, setSpeedPick] = useState(15);
  const [confirmReset, setConfirmReset] = useState(false);

  async function post(url: string, body?: unknown) {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
    await reload();
    refreshAll();
  }

  const playing = !!clock?.speed;
  return (
    <div className="demobar" role="toolbar" aria-label="Demo clock">
      <span className="demobar-time" title="Demo clock (simulated for pilot)">🕖 {clock?.label ?? "…"}</span>
      <button
        className="demobar-btn"
        aria-label={playing ? "Pause demo clock" : "Play demo clock"}
        onClick={() => post("/api/demo/clock", { action: "speed", value: playing ? 0 : speed })}
      >
        {playing ? "⏸" : "▶"}
      </button>
      <button
        className="demobar-btn"
        aria-label="Change speed"
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
          setSpeedPick(next);
          if (playing) post("/api/demo/clock", { action: "speed", value: next });
        }}
      >
        ×{speed}
      </button>
      <button className="demobar-btn" aria-label="Skip 5 minutes" onClick={() => post("/api/demo/clock", { action: "advance", value: 5 })}>
        +5m
      </button>
      <button
        className={`demobar-btn ${confirmReset ? "warn" : ""}`}
        aria-label="Reset demo"
        onClick={async () => {
          if (!confirmReset) {
            setConfirmReset(true);
            setTimeout(() => setConfirmReset(false), 3000);
            return;
          }
          setConfirmReset(false);
          await post("/api/demo/reset");
          window.location.href = "/";
        }}
      >
        {confirmReset ? "Reset?" : "↺"}
      </button>
    </div>
  );
}
