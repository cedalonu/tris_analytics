import test from "node:test";
import assert from "node:assert/strict";
import { transformPreviousDrawV1 } from "./previous-draw-transform-v1";

test("adds one independently to each position with wraparound", () => {
  assert.deepEqual(transformPreviousDrawV1([2, 4, 2, 4, 3]), [3, 5, 3, 5, 4]);
  assert.deepEqual(transformPreviousDrawV1([9, 0, 8, 9, 9]), [0, 1, 9, 0, 0]);
});

test("rejects malformed previous results", () => {
  assert.throws(() => transformPreviousDrawV1([1, 2, 3, 4]), /exactly five/);
  assert.throws(() => transformPreviousDrawV1([1, 2, 3, 4, 10]), /0 to 9/);
  assert.throws(() => transformPreviousDrawV1([1, 2, 3, 4, 1.5]), /0 to 9/);
});
