import {test} from "node:test";
import assert from "node:assert/strict";
import {createDrawSnapshot,resolveSnapshot,NEW_POOL_IDS} from "./output-ledger";
import {buildResearchPool,type Draw} from "../research-core";

const draws:Draw[]=Array.from({length:45},(_,i)=>({
 drawId:100+i,date:"2026-01-01",digits:[i%10,(i+1)%10,(i+2)%10,(i+3)%10,(i+4)%10] as Draw["digits"]
}));
test("freezes seven deterministic methods separately from legacy pools",()=>{
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:4,windowSize:20,createdAt:"2026-11-28T00:00:00.000Z"});
 assert.equal(snapshot.outputs.length,7);
 assert.deepEqual(snapshot.outputs.map(x=>x.kind==="method"?x.methodId:null),NEW_POOL_IDS);
 assert.ok(snapshot.outputs.every(x=>x.positions.length===5&&x.positions.every(p=>p.digits.length===4)));
 assert.equal(snapshot.createdFromDrawId,144);
 assert.ok(snapshot.outputs.every(x=>x.targetDrawId===145));
});
test("accepts exact legacy pools without fabricating missing pools",()=>{
 const legacy=Array.from({length:5},(_,p)=>[p,1,2]);
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20,legacyPools:{final:legacy as Draw["digits"][]}});
 assert.equal(snapshot.outputs.length,8);
 assert.equal(snapshot.outputs[7].id,"pool:final");
 assert.equal(snapshot.outputs[7].kind,"pool");
 assert.equal(snapshot.outputs[7].poolId,"final");
 assert.deepEqual(snapshot.outputs[7].positions.map(p=>p.digits),legacy);
});
test("resolution adds outcomes to all method outputs without mutating frozen data",()=>{
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20});
 const before=JSON.stringify(snapshot.outputs);
 const resolved=resolveSnapshot(snapshot,[4,5,6,7,8],"2026-11-28T01:00:00.000Z");
 assert.equal(resolved.length,7);
 assert.ok(resolved.every(r=>r.positionHitMask.length===5&&r.positionHits>=0&&r.positionHits<=5));
 assert.equal(JSON.stringify(snapshot.outputs),before);
});
test("rejects resolution with malformed official result",()=>{
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20});
 assert.throws(()=>resolveSnapshot(snapshot,[1,2,3,4]),/cinco dígitos/);
});

test("freezes the fourteen-output catalogue as seven methods plus seven legacy pools",()=>{
 const ids=["final","p2","p3","p4","p5","p6","p7"] as const;
 const legacy=Object.fromEntries(ids.map((id,index)=>[id,Array.from({length:5},(_,position)=>[(index+position)%10,((index+position+1)%10)])])) as Record<typeof ids[number],Draw["digits"][]>;
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20,legacyPools:legacy});
 assert.equal(snapshot.schema,"tris-output-ledger-v2");
 assert.equal(snapshot.outputs.length,14);
 assert.equal(snapshot.outputs.filter(x=>x.kind==="method").length,7);
 assert.equal(snapshot.outputs.filter(x=>x.kind==="pool").length,7);
 assert.deepEqual(snapshot.outputs.slice(0,7).map(x=>x.kind==="method"?x.methodId:null),NEW_POOL_IDS);
 assert.deepEqual(snapshot.outputs.slice(7).map(x=>x.kind==="pool"?x.poolId:null),ids);
 for(const output of snapshot.outputs.slice(0,7)){
  assert.equal(output.kind,"method");
  if(output.kind!=="method") throw new Error("Expected method output");
  for(const row of output.positions){
   const history=draws.filter(d=>d.drawId<145).map(d=>d.digits[row.position-1]);
   assert.deepEqual(row.digits,buildResearchPool(history,output.methodId,3,20));
  }
 }
 const frozenBeforeResolution=JSON.stringify(snapshot.outputs);
 const resolved=resolveSnapshot(snapshot,[4,5,6,7,8],"2026-11-28T02:00:00.000Z");
 assert.equal(resolved.length,14);
 assert.deepEqual(resolved.map(row=>row.outputId),snapshot.outputs.map(row=>row.id));
 assert.ok(resolved.every(row=>row.positionHitMask.length===5&&row.positionHits>=0&&row.positionHits<=5));
 assert.equal(JSON.stringify(snapshot.outputs),frozenBeforeResolution,"resolving results must not mutate any frozen method or pool");
});

test("reads and resolves immutable v1 ledger entries without rewriting them",()=>{
 const legacyV1={
  schema:"tris-output-ledger-v1" as const,targetDrawId:145,createdFromDrawId:144,
  createdAt:"2026-11-28T00:00:00.000Z",
  outputs:[{
   id:"pool:frequency",kind:"pool" as const,poolId:"frequency" as const,label:"Frecuencia histórica",
   positions:Array.from({length:5},(_,p)=>({position:(p+1) as 1|2|3|4|5,digits:[p,9] as Draw["digits"]})),
   createdFromDrawId:144,targetDrawId:145,poolSize:2,windowSize:150,algorithmVersion:"tris-positional-pools-v1"
  }]
 };
 const before=JSON.stringify(legacyV1.outputs);
 const resolved=resolveSnapshot(legacyV1,[4,5,6,7,8],"2026-11-28T03:00:00.000Z");
 assert.equal(resolved.length,1);
 assert.equal(resolved[0].outputId,"pool:frequency");
 assert.equal(JSON.stringify(legacyV1.outputs),before,"reading v1 snapshots must not rewrite their frozen outputs");
});

import {calculateLegacyPools} from "./legacy-pool-engine";

test("runner-equivalent legacy engine produces seven real positional pools for the fourteen-output ledger",()=>{
 const ids=["final","p2","p3","p4","p5","p6","p7"] as const;
 const legacyPools:Record<typeof ids[number],Draw["digits"][]>={final:[],p2:[],p3:[],p4:[],p5:[],p6:[],p7:[]};
 for(let position=0;position<5;position++){
  const positionHistory=draws.map(draw=>({win:[draw.digits[position]]}));
  const calculated=calculateLegacyPools(positionHistory,3);
  for(const id of ids) legacyPools[id].push(calculated[id] as Draw["digits"]);
 }
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20,legacyPoolSize:3,legacyWindowSize:50,legacyPools});
 assert.equal(snapshot.outputs.length,14);
 for(let index=0;index<ids.length;index++){
  const id=ids[index],output=snapshot.outputs[7+index];
  assert.equal(output.kind,"pool");
  if(output.kind!=="pool") throw new Error("Expected legacy pool output");
  assert.equal(output.poolId,id);
  assert.deepEqual(output.positions.map(row=>row.digits),legacyPools[id]);
 }
 const resolutions=resolveSnapshot(snapshot,[1,2,3,4,5],"2026-11-28T04:00:00.000Z");
 assert.equal(resolutions.length,14);
 assert.deepEqual(resolutions.map(row=>row.outputId),snapshot.outputs.map(output=>output.id));
});
