import { UNITS_PER_DOLLAR } from "@/lib/constants/kalshi";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Kalshi fixed-point dollars ("0.9500") to $0.0001 units (9500); missing or empty is 0. */
export function toUnits(dollars: unknown): number {
  if (dollars === null || dollars === undefined || dollars === "") return 0;
  return Math.round(Number(dollars) * UNITS_PER_DOLLAR);
}

/** $0.0001 units to dollars, for display and charts; money math stays in units. */
export function unitsToDollars(units: number): number {
  return units / UNITS_PER_DOLLAR;
}

/** $0.0001 units to integer cents, half-up so $0.905 lands on 91. */
export function unitsToCents(units: number): number {
  return Math.floor((units + 50) / 100);
}

/** Kalshi fixed-point count ("3.00") to a whole contract count; missing or empty is 0. */
export function toCount(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  return Math.trunc(Number(value));
}
