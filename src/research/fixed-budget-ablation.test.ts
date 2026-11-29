import test from "node:test";
import assert from "node:assert/strict";
import {aggregateMethodRanks,runFixedBudgetAblation,ABLATION_SUBSETS} from "./fixed-budget-ablation";
const base=[0,1,2,3,4,5,6,7,8,9] as const;
test("Borda rank aggregation is deterministic and respects fixed digit budget",()=>{
 const out=aggregateMethodRanks([ [...base], [...base].reverse() ],5);
 assert.equal(out.length,5);assert.equal(new Set(out).size,5);assert.deepEqual(out,[0,1,2,3,4]);
 assert.deepEqual(aggregateMethodRanks([ [...base], [...base].reverse() ],5),out);
});
test("ablation compares all seven subsets on identical targets and fixed budgets",()=>{
 const digits=Array.from({length:180},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as 0|1|2|3|4|5|6|7|8|9);
 const rows=runFixedBudgetAblation(digits,0,[{phase:"holdout",start:120,end:180}],[3,5],[20]);
 assert.equal(rows.length,ABLATION_SUBSETS.length*2);
 for(const budget of [3,5]){
  const group=rows.filter(r=>r.budget===budget);
  assert.equal(new Set(group.map(r=>r.tested)).size,1);
  assert.equal(new Set(group.map(r=>r.frequencyHits)).size,1);
  assert.ok(group.every(r=>r.tested===60));
 }
});
test("ablation requires a strictly prior training prefix",()=>{
 const digits=Array.from({length:180},(_,i)=>(i%10) as 0|1|2|3|4|5|6|7|8|9);
 const phase=[{phase:"holdout",start:120,end:180}];
 const a=runFixedBudgetAblation(digits,0,phase,[5],[20]);
 const changed=[...digits];changed[150]=((changed[150]+1)%10) as typeof changed[number];
 const b=runFixedBudgetAblation(changed,0,phase,[5],[20]);
 // A target mutation cannot affect its own forecast, only its subsequent forecasts.
 const rowA=a.find(r=>r.subset.length===1&&r.subset[0]==="long-absence")!;
 const rowB=b.find(r=>r.subset.length===1&&r.subset[0]==="long-absence")!;
 assert.notEqual(rowA.hits,rowB.hits);
});
