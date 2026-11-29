import test from "node:test";import assert from "node:assert/strict";import {summarizeSetStability} from "./window-set-stability-audit";
test("set stability computes exact overlap and Jaccard for two identical and one disjoint set",()=>{const s=summarizeSetStability([[1,2,3],[1,2,3],[4,5,6]]);assert.equal(s.pairComparisons,3);assert.equal(s.meanOverlap,1);assert.equal(s.meanJaccard,1/3);assert.equal(s.exactMatchRate,1/3);});
test("set stability rejects malformed sets",()=>{assert.throws(()=>summarizeSetStability([[1]]));assert.throws(()=>summarizeSetStability([[1,1],[2,3]]));});
