/* Money is stored as integer minor units; exchange rates as integer micro-units. */
export const RATE_SCALE = 1_000_000n;

export function rateToMicros(rate: number): number {
  return Math.round(rate * 1_000_000);
}

/** Convert minor units of a source currency to base minor units, rounding half away from zero. */
export function toBase(amountMinor: number, fromDecimals: number, baseDecimals: number, rateMicros: number): number {
  const num = BigInt(amountMinor) * BigInt(rateMicros) * 10n ** BigInt(baseDecimals);
  const den = RATE_SCALE * 10n ** BigInt(fromDecimals);
  let q = num / den;
  const r = num % den;
  const abs = r < 0n ? -r : r;
  if (abs * 2n >= den) q += num < 0n ? -1n : 1n;
  return Number(q);
}
