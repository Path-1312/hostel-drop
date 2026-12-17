"use client";

import { useState } from "react";
import { refreshAll } from "@/components/usePoll";
import { useMe } from "./me";

const BEATS: [string, number][] = [
  ["7:30 start", 19 * 60 + 30],
  ["7:50 near cut-off", 19 * 60 + 50],
  ["8:00 cut-off", 20 * 60],
  ["8:06 cooking", 20 * 60 + 6],
  ["8:21 picked up", 20 * 60 + 21],
  ["8:43 at Aibaan", 20 * 60 + 43],
  ["8:46 at Beauki", 20 * 60 + 46],
];
const SPEEDS = [1, 15, 60];

async function post(url: string, body?: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  refreshAll();
  return r.json().catch(() => ({}));
}

/**
 * Presenter panel (press P). Lives outside the phone so it never shows in the app shots.
 * Drives the demo clock (slots, classmates joining, delivery all follow it) and the steps
 * that happen on other people's phones (the rider typing the OTP).
 */
export default function Presenter({
  rail,
  onToggleRail,
  onEndCard,
  onClose,
}: {
  rail: boolean;
  onToggleRail: () => void;
  onEndCard: () => void;
  onClose: () => void;
}) {
  const { me, reload } = useMe();
  const [speed, setSpeed] = useState(15);
  const [confirmReset, setConfirmReset] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const playing = !!me?.clock.speed;

  const act = async (url: string, body?: unknown) => {
    const r = await post(url, body);
    await reload();
    return r;
  };

  return (
    <div className="presenter" role="toolbar" aria-label="Presenter controls">
      <h4>Demo clock</h4>
      <div className="pt-time">{me?.clock.label ?? "…"}</div>
      <div className="pt-row" style={{ marginTop: 8 }}>
        <button className={playing ? "on" : ""} onClick={() => act("/api/demo/clock", { action: "speed", value: playing ? 0 : speed })}>
          {playing ? "Pause" : "Play"}
        </button>
        <button
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
            setSpeed(next);
            if (playing) act("/api/demo/clock", { action: "speed", value: next });
          }}
        >
          ×{speed}
        </button>
        <button onClick={() => act("/api/demo/clock", { action: "advance", value: 5 })}>+5 min</button>
        <button onClick={() => act("/api/demo/clock", { action: "advance", value: 1 })}>+1</button>
      </div>

      <h4>Jump to</h4>
      <div className="pt-row">
        {BEATS.map(([label, min]) => (
          <button key={label} onClick={() => act("/api/demo/clock", { action: "set", value: min })}>
            {label}
          </button>
        ))}
      </div>

      <h4>Other phones</h4>
      <div className="pt-row">
        <button
          onClick={async () => {
            await act("/api/demo/push");
            setNote("Mess Pulse notification sent.");
          }}
        >
          Send mess push
        </button>
        <button
          onClick={async () => {
            const r = await act("/api/demo/handover");
            setNote(r.ok ? "Rider entered the OTP: handed over." : r.reason ?? "Not possible yet.");
          }}
        >
          Rider enters OTP
        </button>
      </div>

      <h4>Screen</h4>
      <div className="pt-row">
        <button className={rail ? "on" : ""} onClick={onToggleRail}>
          MCP rail (M)
        </button>
        <button onClick={onEndCard}>End card (E)</button>
        <button onClick={() => window.open("/ops", "_blank")}>Ops dashboard ↗</button>
      </div>

      <h4>Reset</h4>
      <div className="pt-row">
        <button
          className={confirmReset ? "warn" : ""}
          onClick={async () => {
            if (!confirmReset) {
              setConfirmReset(true);
              setTimeout(() => setConfirmReset(false), 3000);
              return;
            }
            setConfirmReset(false);
            await act("/api/demo/reset");
            sessionStorage.removeItem("hd-push-seen");
            window.location.href = "/";
          }}
        >
          {confirmReset ? "Tap again: reset to 7:30" : "Reset demo"}
        </button>
        <button onClick={onClose}>Hide (P)</button>
      </div>
      {note && <p className="pt-note">{note}</p>}
      <p className="pt-note">Reset empties the Swiggy cart, clears chats and the MCP rail, and locks Hostel Drop again.</p>
    </div>
  );
}
