import { test } from "node:test";
import { strict as assert } from "node:assert";
import { buildR4GaltonRanking } from "./r4-galton-order";
import type { Digit } from "../research-core";
const digits=[0,1,2,3,4,5,6,7,8,9] as const;
const input={continuity:[3,1,7,0,5,2,9,4,6,8] as Digit[],history:Array.from({length:80},(_,i)=>((i*7+i%3)%10) as Digit)};
test("R4 Galton is deterministic and preserves all ten digits",()=>{
 const a=buildR4GaltonRanking(input),b=buildR4GaltonRanking(input);
 assert.deepEqual(a,b);assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);
 assert.deepEqual(a.base,input.continuity);assert.equal(a.layers.length,a.layerCount+1);
});
test("R4 Galton moves each digit at most one adjacent lane per layer",()=>{
 const r=buildR4GaltonRanking(input);
 for(let k=1;k<r.layers.length;k++)for(const d of r.layers[k-1])assert.ok(Math.abs(r.layers[k-1].indexOf(d)-r.layers[k].indexOf(d))<=1);
});
test("R4 G2/G3/G4 parameter families remain deterministic permutations",()=>{
 const variants=[
  {rankDisagreementWeight:.5,layers:7,thresholdStart:.25},
  {rankDisagreementWeight:.8,layers:11,thresholdStart:.25},
  {rankDisagreementWeight:.68,layers:9,thresholdStart:.25,priority:"left-first" as const},
  {rankDisagreementWeight:.68,layers:9,thresholdStart:.25,priority:"right-first" as const},
  {neighborCoupling:.25,forceDamping:1,layers:9},
  {neighborCoupling:.5,forceDamping:.85,layers:9},
  {neighborCoupling:.75,forceDamping:.7,layers:11},
  {trajectoryMemory:.25,velocityRetention:.5,layers:9},
  {trajectoryMemory:.5,velocityRetention:.65,layers:9},
  {trajectoryMemory:.75,velocityRetention:.8,layers:11},
 ];
 for(const v of variants){const a=buildR4GaltonRanking({...input,...v}),b=buildR4GaltonRanking({...input,...v});assert.deepEqual(a,b);assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);for(let k=1;k<a.layers.length;k++)for(const d of a.layers[k-1])assert.ok(Math.abs(a.layers[k-1].indexOf(d)-a.layers[k].indexOf(d))<=1);}
});
test("zero trajectory memory leaves G3 base dynamics unchanged",()=>{
 const a=buildR4GaltonRanking({...input,layers:9}),b=buildR4GaltonRanking({...input,layers:9,trajectoryMemory:0,velocityRetention:.8});
 assert.deepEqual(a,b);
});
