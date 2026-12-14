/** Mess Pulse forecast - simple and explainable, as in brief section 6. */

export type Meal = "lunch" | "dinner" | "late_night";

export const BASE_RATE: Record<Meal, number> = {
  lunch: 0.02,
  dinner: 0.03,
  late_night: 0.015,
};

export const OPEN_EXTRA_SLOT_ABOVE = 25;
export const PRE_ALERT_KITCHENS_ABOVE = 15;

export interface ForecastInput {
  residents: number;
  meal: Meal;
  avgRating: number; // 1-5, today's mess rating for the hostel
  menuFactor: number; // 0.8-1.4, LLM-scored "how skippable is this menu"
}

export interface Forecast {
  expected: number; // unrounded
  rounded: number;
  openExtraSlot: boolean;
  preAlertKitchens: boolean;
  /** One line for the UI so the forecast is explainable on screen */
  explain: string;
}

export function clampMenuFactor(f: number): number {
  return Math.min(1.4, Math.max(0.8, f));
}

export function expectedOrders(input: ForecastInput): Forecast {
  const menuFactor = clampMenuFactor(input.menuFactor);
  const ratingLift = 1 + 0.35 * (3 - input.avgRating); // worse rating -> more orders
  const expected = input.residents * BASE_RATE[input.meal] * ratingLift * menuFactor;
  // round up: plan for the whole order (25.5 expected -> ~26)
  const rounded = Math.ceil(expected);
  return {
    expected,
    rounded,
    openExtraSlot: expected > OPEN_EXTRA_SLOT_ABOVE,
    preAlertKitchens: expected > PRE_ALERT_KITCHENS_ABOVE,
    explain:
      `${input.residents} residents x ${BASE_RATE[input.meal]} ${input.meal} rate` +
      ` x ${ratingLift.toFixed(3)} (rating ${input.avgRating.toFixed(1)})` +
      ` x ${menuFactor} menu = ~${rounded} orders`,
  };
}

export function averageRating(stars: number[]): number | null {
  if (!stars.length) return null;
  return stars.reduce((a, b) => a + b, 0) / stars.length;
}
