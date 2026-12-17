"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MeProvider, useMe } from "./me";
import PushBanner from "./PushBanner";
import McpRail from "./McpRail";
import Presenter from "./Presenter";
import EndCard from "./EndCard";

const DEVICE_H = 868;
const RAIL_W = 390;

/** Pages with a dark header get a white status bar. */
const DARK_TOP = [/^\/drop/, /^\/order\//];

function StatusBar() {
  const { me } = useMe();
  const path = usePathname();
  const dark = DARK_TOP.some((re) => re.test(path));
  const label = me?.clock.label?.replace(/\s?[AP]M$/, "") ?? "7:30";
  return (
    <div className={`statusbar ${dark ? "dark" : ""}`}>
      <span>{label}</span>
      <span className="sb-icons" aria-hidden>
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
          <path d="M8 2.5c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .7 10.4 10.4 0 0 0 .8 3.6L2 4.9a8.6 8.6 0 0 1 6-2.4Zm0 3.6c1.4 0 2.7.5 3.6 1.4l1.3-1.3A7 7 0 0 0 8 4.3a7 7 0 0 0-4.9 1.9l1.3 1.3c1-.9 2.2-1.4 3.6-1.4Zm0 3.5c.5 0 1 .2 1.3.5L8 11.5 6.7 10.1c.3-.3.8-.5 1.3-.5Z" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.5" stroke="currentColor" opacity="0.4" />
          <rect x="2" y="2" width="17" height="9" rx="2" fill="currentColor" />
          <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity="0.5" />
        </svg>
      </span>
    </div>
  );
}

const RAIL_GAP = 56; // rail's right margin + air between rail and phone

/**
 * Phone scale for this window. The phone is centred in the window whenever the rail fits beside
 * it on the right; on a narrow laptop window it falls back to phone + rail side by side.
 */
function useFit(rail: boolean) {
  const [fit, setFit] = useState({ scale: 1, centered: true });
  useEffect(() => {
    const run = () => {
      const w = window.innerWidth;
      const byH = (window.innerHeight - 32) / DEVICE_H;
      const centeredW = rail ? w - 2 * (RAIL_W + RAIL_GAP) : w - 80;
      const centered = centeredW / 414 >= 0.62;
      const byW = (centered ? centeredW : w - RAIL_W - 120) / 414;
      setFit({ scale: Math.max(0.5, Math.min(1.18, byH, byW)), centered });
    };
    run();
    window.addEventListener("resize", run);
    return () => window.removeEventListener("resize", run);
  }, [rail]);
  return fit;
}

/**
 * The recording stage: the phone (the actual student app) in the middle, the MCP rail on
 * the right, presenter controls hidden on the left. Keys: P presenter · M rail · E end card.
 * On a narrow screen the app fills the window with no frame.
 */
export default function Stage({ children }: { children: React.ReactNode }) {
  const [rail, setRail] = useState(true);
  const [presenter, setPresenter] = useState(false);
  const [end, setEnd] = useState(false);
  const { scale, centered } = useFit(rail);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("hd-stage") ?? "{}");
      if (typeof saved.rail === "boolean") setRail(saved.rail);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    localStorage.setItem("hd-stage", JSON.stringify({ rail }));
  }, [rail]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "p") setPresenter((v) => !v);
      else if (k === "m") setRail((v) => !v);
      else if (k === "e") setEnd((v) => !v);
      else if (k === "escape") setEnd(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MeProvider>
      <div className={`stage ${centered ? "centered" : ""}`}>
        <div className="stage-caption">
          <span className="mark">S</span>
          <span>
            Swiggy · Hostel Drop
            <small>Prototype · Team Late Night Bytes, IIT Gandhinagar</small>
          </span>
        </div>
        {!presenter && (
          <div className="stage-keys">
            <kbd>P</kbd> presenter · <kbd>M</kbd> MCP rail · <kbd>E</kbd> end card
          </div>
        )}
        {presenter && (
          <Presenter
            rail={rail}
            onToggleRail={() => setRail((v) => !v)}
            onEndCard={() => setEnd(true)}
            onClose={() => setPresenter(false)}
          />
        )}

        <div className="device-wrap" style={{ width: 414 * scale, height: DEVICE_H * scale }}>
          <div className="device" style={{ transform: `scale(${scale})` }}>
            <div className="device-screen" id="phone-screen">
              <div className="island" />
              <StatusBar />
              <div className="device-content">{children}</div>
              <div id="phone-overlay" />
              <PushBanner />
              <div className="home-indicator" />
            </div>
          </div>
        </div>

        {rail && <McpRail />}
        {end && <EndCard onClose={() => setEnd(false)} />}
      </div>
    </MeProvider>
  );
}
