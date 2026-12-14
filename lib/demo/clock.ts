/**
 * Demo clock. Slots, classmates joining, the delivery timeline and the rider run
 * all follow this clock, not the wall clock, so one hostel evening can be shown in
 * 3.5 minutes. It starts paused at 7:30 PM; the demo bar plays, speeds up or skips.
 * Time is "demo minutes since midnight" (may be fractional).
 */

export const DEMO_START = 19 * 60 + 30; // 7:30 PM
export const SPEEDS = [0, 1, 15, 60] as const; // 0 = paused, 15 = 1 demo minute every 4 s

interface ClockState {
  base: number; // demo minutes at anchor
  anchor: number; // real ms at anchor
  speed: number;
}

const g = globalThis as unknown as { __hdClock?: ClockState };
const st = () => (g.__hdClock ??= { base: DEMO_START, anchor: Date.now(), speed: 0 });

export function nowMin(): number {
  const s = st();
  return s.base + (s.speed ? ((Date.now() - s.anchor) / 60000) * s.speed : 0);
}

export function setSpeed(speed: number) {
  const s = st();
  s.base = nowMin();
  s.anchor = Date.now();
  s.speed = Math.max(0, Math.min(600, speed));
}

export function advance(minutes: number) {
  const s = st();
  s.base = nowMin() + minutes;
  s.anchor = Date.now();
}

export function setTime(minutes: number) {
  const s = st();
  s.base = minutes;
  s.anchor = Date.now();
}

export function resetClock() {
  g.__hdClock = { base: DEMO_START, anchor: Date.now(), speed: 0 };
}

export function clockView() {
  const m = nowMin();
  return { minutes: m, label: fmtTime(m), speed: st().speed };
}

/** 1215 -> "8:15 PM" */
export function fmtTime(min: number): string {
  const total = Math.floor(min) % (24 * 60);
  const h = Math.floor(total / 60);
  const mm = total % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "20:45" -> 1245 */
export const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
