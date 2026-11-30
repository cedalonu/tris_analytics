import test from "node:test";
import assert from "node:assert/strict";
import { buildFrequencyContour } from "./contour-f";

test("F contour returns complete distinct rankings and multiscale diagnostics",()=>{
 const history=Array.from({length:240},(_,i)=>(i%10) as 0|1|2|3|4|5|6|7|8|9);
 const result=buildFrequencyContour(history,[10,20,50,100]);
 assert.deepEqual(result.windows,[10,20,50,100]);
 assert.equal(result.rows.length,10);
 for(const ranking of Object.values(result.rankings)){
  assert.equal(ranking.length,10);
  assert.equal(new Set(ranking).size,10);
 }
});
test("F contour does not fabricate trend evidence when there is no history",()=>{
 const result=buildFrequencyContour([]);
 assert.ok(result.rows.every(r=>r.level===0&&r.warming===0&&r.persistence===0));
});
