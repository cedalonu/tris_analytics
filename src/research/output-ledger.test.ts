import {test} from "node:test";
import assert from "node:assert/strict";
import {createDrawSnapshot,resolveSnapshot,NEW_POOL_IDS} from "./output-ledger";
import type {Draw} from "../research-core";

const draws:Draw[]=Array.from({length:45},(_,i)=>({
 drawId:100+i,date:"2026-01-01",digits:[i%10,(i+1)%10,(i+2)%10,(i+3)%10,(i+4)%10] as Draw["digits"]
}));
test("freezes seven new pools and keeps legacy pools separate",()=>{
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:4,windowSize:20,createdAt:"2026-11-28T00:00:00.000Z"});
 assert.equal(snapshot.outputs.length,7);
 assert.deepEqual(snapshot.outputs.map(x=>x.poolId),NEW_POOL_IDS);
 assert.ok(snapshot.outputs.every(x=>x.positions.length===5&&x.positions.every(p=>p.digits.length===4)));
 assert.equal(snapshot.createdFromDrawId,144);
 assert.ok(snapshot.outputs.every(x=>x.targetDrawId===145));
});
test("accepts exact legacy pools without fabricating missing pools",()=>{
 const legacy=Array.from({length:5},(_,p)=>[p,1,2]);
 const snapshot=createDrawSnapshot({draws,targetDrawId:145,poolSize:3,windowSize:20,legacyPools:{final:legacy as Draw["digits"][]}});
 assert.equal(snapshot.outputs.length,8);
 assert.equal(snapshot.outputs[7].id,"pool:final");
 assert.deepEqual(snapshot.outputs[7].positions.map(p=>p.digits),legacy);
});
test("resolution adds outcomes to all pools and does not mutate frozen output",()=>{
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
