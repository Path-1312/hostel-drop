/**
 * Drop slots. These are SIMULATED FOR PILOT (brief section 6): Swiggy MCP has no
 * pooling or slot concept, so the app owns them. Step 3 adds the full slot store;
 * Step 2 only needs the 8:45 PM dinner drop that Drop Buddy fills.
 */
import { dropDeliveryFee, ordersToFree } from "./logic/fees";

export interface DropSlot {
  id: string;
  hostel: string;
  label: string; // "8:45 PM"
  meal: "lunch" | "dinner" | "late_night";
  cutoffLabel: string; // orders close 30 min before
  ordersInSlot: number; // seeded count, plus orders placed in the demo
  maxEtaMinutes: number; // restaurants must deliver within this to make the slot
}

const SEED: DropSlot[] = [
  { id: "hb-lunch-1300", hostel: "Hostel B", label: "1:00 PM", meal: "lunch", cutoffLabel: "12:30 PM", ordersInSlot: 6, maxEtaMinutes: 45 },
  { id: "hb-dinner-2045", hostel: "Hostel B", label: "8:45 PM", meal: "dinner", cutoffLabel: "8:15 PM", ordersInSlot: 9, maxEtaMinutes: 45 },
  { id: "hb-late-2330", hostel: "Hostel B", label: "11:30 PM", meal: "late_night", cutoffLabel: "11:00 PM", ordersInSlot: 3, maxEtaMinutes: 45 },
];

const g = globalThis as unknown as { __hdSlots?: DropSlot[] };
const slots = () => (g.__hdSlots ??= SEED.map((s) => ({ ...s })));

export const DEFAULT_SLOT_ID = "hb-dinner-2045";

export function getSlot(id: string = DEFAULT_SLOT_ID): DropSlot {
  return slots().find((s) => s.id === id) ?? slots()[1];
}
export function listSlots(): DropSlot[] {
  return slots();
}

export function slotSnapshot(s: DropSlot) {
  return {
    ...s,
    fee: dropDeliveryFee(s.ordersInSlot),
    toFree: ordersToFree(s.ordersInSlot),
    simulated: true as const,
  };
}
export type SlotSnapshot = ReturnType<typeof slotSnapshot>;

export function resetSlots() {
  g.__hdSlots = SEED.map((s) => ({ ...s }));
}
