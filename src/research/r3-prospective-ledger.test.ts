import {test} from "node:test";
import assert from "node:assert/strict";
import type {Draw} from "../research-core";
import {freezeR3Forecasts,resolveR3Forecast,r3HistorySha256,summarizeR3Prospective} from "./r3-prospective-ledger";

const history:Draw[]=Array.from({length:180},(_,i)=>({drawId:1000+i,date:"2026-01-01",digits:[i%10,(i+1)%10,(i+2)%10,(i+3)%10,(i+4)%10] as Draw["digits"]}));
const sourceSha="a".repeat(64);
test("freezes exactly the three R3 configs, deterministically, with five unique candidates",()=>{
 const a=freezeR3Forecasts(history,1180,sourceSha,"2026-12-01T12:00:00.000Z");
 const b=freezeR3Forecasts(history,1180,sourceSha,"2026-12-01T12:00:00.000Z");
 assert.equal(a.length,3);assert.deepEqual(a,b);
 assert.deepEqual(a.map(x=>x.configId),["v3-consensus-equilibrium","motor-m1-m2-w100","motor-m3-w200"]);
 assert.ok(a.every(x=>x.prediction.length===5&&new Set(x.prediction).size===5&&x.targetDrawId===1180&&x.historyThroughDrawId===1179));
});
test("rejects non-next target and invalid source fingerprint",()=>{
 assert.throws(()=>freezeR3Forecasts(history,1181,sourceSha),/siguiente/);
 assert.throws(()=>freezeR3Forecasts(history,1180,"bad"),/SHA-256/);
});
test("resolves only exact target against identical pre-result history and preserves prediction",()=>{
 const f=freezeR3Forecasts(history,1180,sourceSha,"2026-12-01T12:00:00.000Z")[0],before=JSON.stringify(f);
 const actual:Draw={drawId:1180,date:"2026-12-01",digits:[1,2,f.prediction[0],4,5]};
 const r=resolveR3Forecast(f,actual,history,"2026-12-01T12:01:00.000Z");
 assert.equal(r.hit,true);assert.equal(JSON.stringify(f),before);
 assert.throws(()=>resolveR3Forecast(f,{...actual,drawId:1181},history,"2026-12-01T12:01:00.000Z"),/no corresponde/);
 assert.throws(()=>resolveR3Forecast(f,actual,history.slice(1),"2026-12-01T12:01:00.000Z"),/huella/);
});
test("summary counts resolved and pending forecasts by frozen configuration",()=>{
 const fs=freezeR3Forecasts(history,1180,sourceSha,"2026-12-01T12:00:00.000Z");
 const actual:Draw={drawId:1180,date:"2026-12-01",digits:[1,2,fs[0].prediction[0],4,5]};
 const resolved=[resolveR3Forecast(fs[0],actual,history,"2026-12-01T12:01:00.000Z")];
 const summary=summarizeR3Prospective(fs,resolved);
 assert.equal(summary.length,3);assert.equal(summary[0].hits,1);assert.equal(summary[0].resolved,1);assert.equal(summary[1].pending,1);
 assert.equal(r3HistorySha256(history).length,64);
});
