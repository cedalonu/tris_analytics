import test from "node:test";import assert from "node:assert/strict";import {summarizeAbsencePair} from "./absence-pair-overlap-audit";
test("opposing sets overlap and disjoint rates",()=>{assert.deepEqual(summarizeAbsencePair([1,2,3],[4,5,6]),{count:1,meanIntersection:0,meanUnion:6,disjointRate:1,identicalRate:0,meanJaccard:0});});
test("identical sets",()=>{const r=summarizeAbsencePair([2,3],[3,2]);assert.equal(r.identicalRate,1);assert.equal(r.meanJaccard,1);});
test("invalid sets rejected",()=>{assert.throws(()=>summarizeAbsencePair([1,1],[2]));});
