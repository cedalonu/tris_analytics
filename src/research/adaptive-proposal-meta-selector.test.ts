import test from "node:test";
import assert from "node:assert/strict";
import {selectAdaptiveProposalWeights,PROPOSAL_KINDS,type AdaptiveProposalOutcome} from "./adaptive-proposal-meta-selector";

function rows(n=40):AdaptiveProposalOutcome[]{
 const out:AdaptiveProposalOutcome[]=[];
 for(let draw=1;draw<=n;draw++)for(const kind of PROPOSAL_KINDS){
  const strong=kind==="transition";
  out.push({targetDrawId:draw,position:2,poolSize:5,budget:3,regime:"mixed",kind,
   hit:strong?draw%4!==0:draw%4===0,baselineHit:draw%4===0});
 }
 return out;
}
test("aprende solo de outcomes anteriores y mantiene exploración",()=>{
 const result=selectAdaptiveProposalWeights(rows(),{beforeDrawId:41,position:2,poolSize:5,budget:3,regime:"mixed"});
 assert.equal(result.evidenceScope,"position-pool-budget-regime");
 assert.ok(result.weights.transition>result.weights.continuity);
 assert.ok(PROPOSAL_KINDS.every(k=>result.weights[k]>0));
 assert.ok(Math.abs(PROPOSAL_KINDS.reduce((s,k)=>s+result.weights[k],0)-1)<1e-10);
 assert.ok(Math.max(...PROPOSAL_KINDS.map(k=>result.weights[k]))<=0.4000001);
});
test("bloquea cualquier outcome del objetivo o del futuro",()=>{
 assert.throws(()=>selectAdaptiveProposalWeights([...rows(),{...rows()[0],targetDrawId:41}],{beforeDrawId:41,position:2,poolSize:5,budget:3,regime:"mixed"}),/future or target/);
});
test("retrocede a contexto amplio si el régimen tiene poco soporte",()=>{
 const input=rows().map(r=>({...r,regime:r.targetDrawId>38?"transition":"mixed"}));
 const result=selectAdaptiveProposalWeights(input,{beforeDrawId:41,position:2,poolSize:5,budget:3,regime:"transition"});
 assert.equal(result.evidenceScope,"position-pool-budget");
});
test("sin historial devuelve mezcla uniforme",()=>{
 const result=selectAdaptiveProposalWeights([],{beforeDrawId:100,position:0,poolSize:3,budget:2,regime:"mixed"});
 assert.equal(result.evidenceScope,"no-history");
 assert.ok(PROPOSAL_KINDS.every(k=>Math.abs(result.weights[k]-.2)<1e-10));
});
