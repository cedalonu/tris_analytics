import test from "node:test";
import assert from "node:assert/strict";
import {scoreRanks,tieAwareInclusion,runTieAwareFixedBudgetAblation,TIE_AUDIT_SUBSETS} from "./tie-aware-fixed-budget-ablation";
const base=[0,1,2,3,4,5,6,7,8,9] as const;
test("exact inverse rankings produce an all-digit tie, not an ascending-digit prediction",()=>{
 const scores=scoreRanks([[...base],[...base].reverse()]);
 assert.equal(new Set(scores).size,1);
 assert.deepEqual(tieAwareInclusion(scores,0,3),{probability:.3,ambiguous:true,tieSize:10,slots:3});
 assert.deepEqual(tieAwareInclusion(scores,9,5),{probability:.5,ambiguous:true,tieSize:10,slots:5});
});
test("adding a third ranking to an exact inverse pair reproduces its ranking",()=>{
 const third=[...base].reverse();
 const scores=scoreRanks([[...base],[...base].reverse(),third]);
 assert.equal(tieAwareInclusion(scores,9,5).probability,Number(third.slice(0,5).includes(9)));
});
test("tie-aware ablation preserves equal targets and reports cutoff ambiguity",()=>{
 const digits=Array.from({length:180},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as 0|1|2|3|4|5|6|7|8|9);
 const rows=runTieAwareFixedBudgetAblation(digits,0,[{phase:"holdout",start:120,end:180}],[3,5],[20]);
 assert.equal(rows.length,TIE_AUDIT_SUBSETS.length*2);
 for(const budget of [3,5]){
  const group=rows.filter(r=>r.budget===budget);
  assert.ok(group.every(r=>r.tested===60));
  assert.equal(new Set(group.map(r=>r.frequencyExpectedHits)).size,1);
 }
 const pair=rows.find(r=>r.subset.length===2&&r.subset.includes("long-absence")&&r.subset.includes("short-absence")&&r.budget===3)!;
 assert.ok(Math.abs(pair.expectedHitRate-.3)<1e-12);
 assert.equal(pair.ambiguousRate,1);
});
