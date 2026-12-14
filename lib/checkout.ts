/** S4 numbers: "Order alone now" (Swiggy's real cart) vs "Join the drop" (fill-meter fee). */
import type { CartView } from "./swiggy/normalize";
import { aloneDeliveryFee } from "./logic/fees";

export interface Comparison {
  itemTotal: number;
  taxes: number;
  coupon: number;
  alone: { delivery: number | null; deliveryLabel: string; total: number | null; estimated: boolean };
  drop: { delivery: number; total: number };
  /** delivery saved by joining; uses Rs 30 (low end of the estimate) if Swiggy showed no fee */
  saving: number;
  savingEstimated: boolean;
}

export function compare(cart: CartView, dropFee: number): Comparison {
  const itemTotal = cart.itemTotal ?? cart.items.reduce((a, i) => a + (i.total ?? 0), 0);
  const taxes = cart.taxes ?? 0;
  const coupon = cart.couponDiscount ?? 0;
  const fee = aloneDeliveryFee(cart.deliveryCharge);
  const base = Math.max(0, itemTotal + taxes - coupon);
  // Swiggy's to_pay is the real "alone" total when it's there
  const aloneTotal = fee.amount != null ? (cart.toPay ?? base + fee.amount) : null;
  const dropTotal = base + dropFee;
  const aloneForSaving = fee.amount ?? 30;
  return {
    itemTotal,
    taxes,
    coupon,
    alone: { delivery: fee.amount, deliveryLabel: fee.label, total: aloneTotal, estimated: fee.estimated },
    drop: { delivery: dropFee, total: dropTotal },
    saving: Math.max(0, aloneForSaving - dropFee),
    savingEstimated: fee.estimated,
  };
}

/** Names of the payment methods get_payment_options returned (shown only, never used). */
export function paymentMethodNames(data: any): string[] {
  const names = new Set<string>();
  const add = (m: any) => {
    const n = m?.displayName ?? m?.groupName ?? m?.id;
    if (n && m?.enabled !== false) names.add(String(n));
  };
  for (const m of data?.allMethods ?? []) add(m);
  for (const p of [data?.platforms?.mobile, data?.platforms?.desktop]) {
    if (p?.groupName) names.add(String(p.groupName));
  }
  if (data?.cod?.available) names.add(data.cod.displayName ?? "Cash on delivery");
  if (data?.swiggyMoney?.available) names.add(data.swiggyMoney.displayName ?? "Swiggy Money");
  return [...names].slice(0, 6);
}
