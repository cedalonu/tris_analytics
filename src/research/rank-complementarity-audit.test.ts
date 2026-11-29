import test from "node:test";
import assert from "node:assert/strict";
import {spearmanRankCorrelation,runRankComplementarityAudit} from "./rank-complementarity-audit";
const digits=[0,1,2,3,4,5,6,7,8,9] as const;
test("rank correlation detects identical and inverse orderings",()=>{
 assert.equal(spearmanRankCorrelation([...digits],[...digits]),1);
 assert.equal(spearmanRankCorrelation([...digits],[...digits].reverse()),-1);
});
test("complementarity audit reports selection changes and past-only phase counts",()=>{
 const history=Array.from({length:180},(_,i)=>((i*7+Math.floor(i/11)*3)%10) as 0|1|2|3|4|5|6|7|8|9);
 const rows=runRankComplementarityAudit(history,2,[{phase:"holdout",start:120,end:180}],[3,5],[20]);
 assert.equal(rows.length,2);
 assert.ok(rows.every(r=>r.tested===60));
 assert.ok(rows.every(r=>r.combinedHits>=0&&r.combinedHits<=60));
 assert.ok(rows.every(r=>r.combinedEqualsPool6>=0&&r.combinedEqualsPool6<=60));
 assert.ok(rows.every(r=>r.pool6AddedDigits===r.pool6RemovedDigits));
});
