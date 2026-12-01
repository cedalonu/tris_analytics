import type { Digit } from "../research-core";

/**
 * Iteration 1: deterministic +1 modulo 10, independently at each position.
 * Uses only the immediately preceding official draw.
 */
export function transformPreviousDrawV1(previousDigits: readonly number[]): Digit[] {
  if (previousDigits.length !== 5 || previousDigits.some(d => !Number.isInteger(d) || d < 0 || d > 9)) {
    throw new Error("previous draw must contain exactly five digits from 0 to 9");
  }
  return previousDigits.map(d => ((d + 1) % 10) as Digit);
}
