import test from "node:test";
import assert from "node:assert/strict";
import { buildAdaptiveSelection } from "./adaptive-selection-engine";

const history=Array.from({length:240},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as 0|1|2|3|4|5|6|7|8|9);

test("genera cinco propuestas distintas sin reemplazar los 14 pools",()=>{
 const result=buildAdaptiveSelection(history,2,4,[2,3,5,8,10]);
 assert.equal(result.proposals.length,5);
 assert.equal(Object.keys(result.base.pools).length,14);
 assert.deepEqual(result.proposals.map(p=>p.kind),["adaptive","continuity","transition","equilibrium","pool-consensus"]);
 assert.ok(result.proposals.every(p=>p.ranking.length===10));
 assert.equal(result.metaBudgets.length,5);
 assert.ok(result.metaBudgets.every(x=>x.digits.length===x.size));
 assert.ok(result.metaBudgets.every(x=>Math.abs(Object.values(x.meta.weights).reduce((s,v)=>s+v,0)-1)<1e-10));
});

test("cada propuesta mantiene presupuestos anidados y válidos",()=>{
 const result=buildAdaptiveSelection(history,0,3,[2,3,5,8,10]);
 for(const proposal of result.proposals){
  assert.deepEqual(proposal.budgets.map(x=>x.size),[2,3,5,8,10]);
  for(let i=1;i<proposal.budgets.length;i++)
   assert.ok(proposal.budgets[i-1].digits.every(d=>proposal.budgets[i].digits.includes(d)));
 }
});

test("la salida es determinista y el contexto no usa el sorteo objetivo",()=>{
 const a=buildAdaptiveSelection(history,1,4);
 const b=buildAdaptiveSelection(history,1,4);
 assert.deepEqual(a,b);
 const extended=buildAdaptiveSelection([...history,9],1,4);
 assert.equal(extended.historyCount,history.length+1);
 assert.equal(a.historyCount,history.length);
});

test("con historial corto reporta baja confianza y no inventa volatilidad",()=>{
 const result=buildAdaptiveSelection([1,2,3,4,5,6,7,8,9,0],0,3);
 assert.equal(result.context.confidence,"low");
 assert.equal(result.context.volatility20,null);
});

test("compact history plus global counts reproduces full-history pools and rankings",()=>{
 const long=Array.from({length:650},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as 0|1|2|3|4|5|6|7|8|9);
 const counts=Array.from({length:10},(_,d)=>long.filter(x=>x===d).length);
 const full=buildAdaptiveSelection(long,3,4,[5]);
 const compact=buildAdaptiveSelection(long.slice(-400),3,4,[5],{beforeDrawId:651,outcomes:[],globalCounts:counts,historyCount:long.length});
 assert.equal(compact.historyCount,full.historyCount);
 assert.deepEqual(compact.base.pools,full.base.pools);
 assert.deepEqual(compact.proposals.map(p=>p.budgets.map(b=>b.digits)),full.proposals.map(p=>p.budgets.map(b=>b.digits)));
 assert.equal(compact.context.confidence,full.context.confidence);
});
