/** Per-chat state for Drop Buddy (in memory; single-user localhost prototype). */
import type { CartView } from "../swiggy/normalize";
import type { LlmProvider } from "../llm/types";
import type { SlotDish } from "./dishes";
import { DEFAULT_SLOT_ID, nextOpenSlot, profile } from "../store";

export interface DishOption extends SlotDish {
  optionId: string; // short id the model and the UI use, e.g. "o3"
  why?: string; // one line on why it fits, shown on the card
}

export interface BuddySession {
  id: string;
  slotId: string;
  provider: LlmProvider;
  options: Map<string, DishOption>;
  nextOptionNo: number;
  lastCart: CartView | null;
  createdAt: number;
}

const g = globalThis as unknown as { __hdSessions?: Map<string, BuddySession> };
const sessions = () => (g.__hdSessions ??= new Map());

export function getSession(id: string, makeProvider: () => LlmProvider): BuddySession {
  let s = sessions().get(id);
  if (!s) {
    s = {
      id,
      slotId: nextOpenSlot(profile().hostelId)?.id ?? DEFAULT_SLOT_ID,
      provider: makeProvider(),
      options: new Map(),
      nextOptionNo: 1,
      lastCart: null,
      createdAt: Date.now(),
    };
    sessions().set(id, s);
  }
  return s;
}

export function dropSession(id: string) {
  sessions().delete(id);
}

export function dropAllSessions() {
  sessions().clear();
}
