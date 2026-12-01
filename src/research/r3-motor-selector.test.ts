import test from "node:test";
import assert from "node:assert/strict";
import { selectR3MotorByRecentPerformance, type R3MotorObservation } from "./r3-motor-selector";

function observationsFor(drawCount: number, hitByKey: (motor: string, window: number, draw: number) => boolean): R3MotorObservation[] {
  const rows: R3MotorObservation[] = [];
  for (let drawId = 1; drawId <= drawCount; drawId++) {
    for (const motor of ["M0", "M1", "M2", "M3"] as const) {
      for (const window of [20, 50, 100, 200, 500] as const) {
        rows.push({ drawId, motor, window, hit: hitByKey(motor, window, drawId) });
      }
    }
  }
  return rows;
}

test("selector chooses the strongest recent motor/window deterministically", () => {
  const rows = observationsFor(60, (motor, window) =>
    motor === "M3" && window === 500
  );
  const result = selectR3MotorByRecentPerformance(rows, { lookback: 60, minSamples: 50 });
  assert.equal(result.motor, "M3");
  assert.equal(result.window, 500);
  assert.equal(result.hitRate, 1);
  assert.equal(result.samples, 60);
  assert.equal(result.fallback, false);
});

test("selector uses stable tie-breaking: motor order then shorter window", () => {
  const rows = observationsFor(60, () => true);
  const result = selectR3MotorByRecentPerformance(rows, { lookback: 60, minSamples: 50 });
  assert.equal(result.motor, "M0");
  assert.equal(result.window, 20);
});

test("selector ignores observations outside the recent lookback", () => {
  const rows = observationsFor(60, (_motor, _window, drawId) => drawId <= 40);
  const result = selectR3MotorByRecentPerformance(rows, { lookback: 20, minSamples: 10 });
  assert.equal(result.hitRate, 0);
  assert.equal(result.motor, "M0");
  assert.equal(result.window, 20);
});

test("selector falls back when there are too few completed observations", () => {
  const rows = observationsFor(10, () => true);
  const result = selectR3MotorByRecentPerformance(rows);
  assert.equal(result.fallback, true);
  assert.equal(result.motor, "M0");
  assert.equal(result.window, 20);
});

test("selector rejects invalid lookback and malformed observations", () => {
  assert.throws(() => selectR3MotorByRecentPerformance([], { lookback: 0 }));
  assert.throws(() => selectR3MotorByRecentPerformance([
    { drawId: 1, motor: "M0", window: 20, hit: true } as R3MotorObservation,
  ], { lookback: 10, minSamples: 11 }));
});
