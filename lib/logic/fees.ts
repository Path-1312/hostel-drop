/** Fee meter - must match deck slide 2 exactly: Rs 30 -> Rs 15 -> Rs 0 as the hostel joins. */

export const FREE_AT = 15;
export const DISCOUNT_AT = 5;

export function dropDeliveryFee(ordersInSlot: number): number {
  if (ordersInSlot >= FREE_AT) return 0; // "fill the drop" -> free
  if (ordersInSlot >= DISCOUNT_AT) return 15;
  return 30;
}

/** "N more orders = free" (0 once the slot is full) */
export function ordersToFree(ordersInSlot: number): number {
  return Math.max(0, FREE_AT - ordersInSlot);
}

/** Next fee step the student can unlock, for the meter label. */
export function nextFeeStep(ordersInSlot: number): { fee: number; ordersNeeded: number } | null {
  if (ordersInSlot >= FREE_AT) return null;
  if (ordersInSlot >= DISCOUNT_AT) return { fee: 0, ordersNeeded: FREE_AT - ordersInSlot };
  return { fee: 15, ordersNeeded: DISCOUNT_AT - ordersInSlot };
}

export interface AloneFee {
  amount: number | null; // null when we only have an estimate range
  label: string;
  estimated: boolean;
}

/**
 * "Order alone now" delivery fee for the S4 comparison.
 * Uses the fee the real Swiggy cart shows (get_food_cart pricing.delivery_charge);
 * if missing, shows "~Rs 30-45" and labels it estimated.
 */
export function aloneDeliveryFee(cartDeliveryCharge: number | null | undefined): AloneFee {
  if (typeof cartDeliveryCharge === "number" && cartDeliveryCharge > 0) {
    return { amount: cartDeliveryCharge, label: `Rs ${cartDeliveryCharge}`, estimated: false };
  }
  return { amount: null, label: "~Rs 30-45 (estimated)", estimated: true };
}
