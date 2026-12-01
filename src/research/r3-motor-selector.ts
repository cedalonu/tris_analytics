import type { R3MotorName } from "./r3-motor-generator";

export type R3MotorWindow = 20 | 50 | 100 | 200 | 500;

export type R3MotorObservation = {
  /** Draw whose outcome has already been observed. Never include the target being predicted. */
  drawId: number;
  motor: R3MotorName;
  window: R3MotorWindow;
  hit: boolean;
};

export type R3MotorSelectorResult = {
  motor: R3MotorName;
  window: R3MotorWindow;
  hits: number;
  samples: number;
  hitRate: number;
  lookback: number;
  fallback: boolean;
};

const MOTOR_ORDER: R3MotorName[] = ["M0", "M1", "M2", "M3"];
const WINDOW_ORDER: R3MotorWindow[] = [20, 50, 100, 200, 500];

/**
 * Selects one deterministic motor/window using only completed, prior-draw outcomes.
 *
 * Caller contract: observations must be strictly earlier than the draw being
 * predicted. This function does not inspect or accept the target outcome.
 * Ties are resolved by fixed motor order, then shorter window.
 */
export function selectR3MotorByRecentPerformance(
  observations: R3MotorObservation[],
  options: { lookback?: number; minSamples?: number } = {},
): R3MotorSelectorResult {
  const lookback = options.lookback ?? 200;
  const minSamples = options.minSamples ?? 50;
  if (!Number.isInteger(lookback) || lookback < 1) throw new Error("Lookback R3 inválido.");
  if (!Number.isInteger(minSamples) || minSamples < 1 || minSamples > lookback) {
    throw new Error("Mínimo de muestras R3 inválido.");
  }

  for (const row of observations) {
    if (!Number.isInteger(row.drawId) || row.drawId < 0 || typeof row.hit !== "boolean") {
      throw new Error("Observación R3 inválida.");
    }
    if (!MOTOR_ORDER.includes(row.motor) || !WINDOW_ORDER.includes(row.window)) {
      throw new Error("Motor o ventana R3 desconocidos.");
    }
  }

  const drawIds = [...new Set(observations.map(row => row.drawId))].sort((a, b) => a - b);
  const activeIds = new Set(drawIds.slice(-lookback));
  const totals = new Map<string, { hits: number; samples: number }>();
  for (const motor of MOTOR_ORDER) {
    for (const window of WINDOW_ORDER) totals.set(motor + ":" + window, { hits: 0, samples: 0 });
  }
  for (const row of observations) {
    if (!activeIds.has(row.drawId)) continue;
    const total = totals.get(row.motor + ":" + row.window)!;
    total.samples++;
    if (row.hit) total.hits++;
  }
  const candidates = MOTOR_ORDER.flatMap(motor =>
    WINDOW_ORDER.map(window => {
      const total = totals.get(motor + ":" + window)!;
      return {
        motor, window, hits: total.hits, samples: total.samples,
        hitRate: total.samples ? total.hits / total.samples : 0,
      };
    })
  ).filter(row => row.samples >= minSamples);

  candidates.sort((a, b) =>
    b.hitRate - a.hitRate ||
    MOTOR_ORDER.indexOf(a.motor) - MOTOR_ORDER.indexOf(b.motor) ||
    WINDOW_ORDER.indexOf(a.window) - WINDOW_ORDER.indexOf(b.window)
  );

  const best = candidates[0];
  if (!best) {
    return {
      motor: "M0", window: 20, hits: 0, samples: 0, hitRate: 0,
      lookback, fallback: true,
    };
  }
  return { ...best, lookback, fallback: false };
}
