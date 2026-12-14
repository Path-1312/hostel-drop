/** Per-chat state for Drop Buddy (in memory; single-user localhost prototype). */
import type { MenuItem, CartView } from "../swiggy/normalize";
import type { LlmProvider } from "../llm/types";
import { DEFAULT_SLOT_ID } from "../slots";

export interface DishOption extends MenuItem {
  optionId: string; // short id the model and the UI use, e.g. "o3"
  etaMinutes: number | null;
  slotEligible: boolean | null; // null = ETA unknown
}

export interface BuddySession {
  id: string;
  slotId: string;
  addressId: string | null;
  provider: LlmProvider;
  options: Map<string, DishOption>;
  nextOptionNo: number;
  lastCart: CartView | null;
  /** set when the user agreed to replace a cart from another restaurant */
  allowCartReplace: boolean;
  createdAt: number;
}

const g = globalThis as unknown as { __hdSessions?: Map<string, BuddySession> };
const sessions = () => (g.__hdSessions ??= new Map());

export function getSession(id: string, makeProvider: () => LlmProvider): BuddySession {
  let s = sessions().get(id);
  if (!s) {
    s = {
      id,
      slotId: DEFAULT_SLOT_ID,
      addressId: process.env.HOSTEL_ADDRESS_ID || null,
      provider: makeProvider(),
      options: new Map(),
      nextOptionNo: 1,
      lastCart: null,
      allowCartReplace: false,
      createdAt: Date.now(),
    };
    sessions().set(id, s);
  }
  return s;
}

export function dropSession(id: string) {
  sessions().delete(id);
}

/** Restaurant ETA cache, shared across chats: restaurantId -> minutes (per address). */
const etaCache = ((globalThis as any).__hdEta ??= new Map<string, number | null>()) as Map<
  string,
  number | null
>;
export const etaKey = (addressId: string, restaurantId: string) => `${addressId}:${restaurantId}`;
export { etaCache };
