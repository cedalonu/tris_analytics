import { test } from "node:test";
import { strict as assert } from "node:assert";
import { buildR5GaltonRanking } from "./r5-galton-order";
import type { Digit } from "../research-core";
const digits=[0,1,2,3,4,5,6,7,8,9] as const;
test("R5 Galton engine is deterministic and preserves a permutation",()=>{
 const input: {transition:Digit[];complementary:Digit[];history:Digit[]}={transition:[2,1,4,0,3,5,6,7,8,9],complementary:[9,8,7,6,5,4,3,2,1,0],history:[1,2,2,4,1,7,3,2,8,2,5,1,9,2,0,2,6,2,1,3]};
 const a=buildR5GaltonRanking(input),b=buildR5GaltonRanking(input);
 assert.deepEqual(a,b);
 assert.equal(a.final.length,10);
 assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);
 assert.equal(a.layers.length,a.layerCount+1);
 assert.ok(a.moves>=0);
});
test("R5 Galton movement is bounded to one adjacent lane per layer",()=>{
 const result=buildR5GaltonRanking({transition:[0,1,2,3,4,5,6,7,8,9],complementary:[9,8,7,6,5,4,3,2,1,0],history:Array.from({length:40},(_,i)=>(i%10) as Digit)});
 for(let layer=1;layer<result.layers.length;layer++){
  const prior=result.layers[layer-1],next=result.layers[layer];
  for(const d of prior){assert.ok(Math.abs(prior.indexOf(d)-next.indexOf(d))<=1);}
 }
});
test("R5 G2 parameter variants are reproducible and remain valid permutations",()=>{
 const input={transition:[...digits] as Digit[],complementary:[9,8,7,6,5,4,3,2,1,0] as Digit[],history:Array.from({length:50},(_,i)=>(i%10) as Digit)};
 const variants=[
  {rankDisagreementWeight:0.5,layers:7,thresholdStart:0.25,priority:"alternate" as const},
  {rankDisagreementWeight:0.8,layers:11,thresholdStart:0.25,priority:"alternate" as const},
  {rankDisagreementWeight:0.68,layers:9,thresholdStart:0.25,priority:"left-first" as const},
  {rankDisagreementWeight:0.68,layers:9,thresholdStart:0.25,priority:"right-first" as const},
 ];
 for(const settings of variants){const a=buildR5GaltonRanking({...input,...settings}),b=buildR5GaltonRanking({...input,...settings});assert.deepEqual(a,b);assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);assert.equal(a.layers.length,a.layerCount+1);}
});

test("R5 G3 neighbor coupling is deterministic and preserves a permutation",()=>{
 const input={transition:[...digits] as Digit[],complementary:[9,8,7,6,5,4,3,2,1,0] as Digit[],history:Array.from({length:60},(_,i)=>(i%10) as Digit)};
 for(const settings of [{neighborCoupling:0.25,forceDamping:1,layers:9},{neighborCoupling:0.5,forceDamping:0.85,layers:9},{neighborCoupling:0.75,forceDamping:0.7,layers:11}]){
  const a=buildR5GaltonRanking({...input,...settings}),b=buildR5GaltonRanking({...input,...settings});
  assert.deepEqual(a,b);assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);assert.equal(a.layers.length,a.layerCount+1);
  for(let layer=1;layer<a.layers.length;layer++){const prior=a.layers[layer-1],next=a.layers[layer];for(const d of prior)assert.ok(Math.abs(prior.indexOf(d)-next.indexOf(d))<=1);}
 }
});


test("R5 G4 trajectory memory is deterministic, bounded, and preserves permutations",()=>{
 const input={transition:[...digits] as Digit[],complementary:[9,8,7,6,5,4,3,2,1,0] as Digit[],history:Array.from({length:60},(_,i)=>(i%10) as Digit)};
 for(const settings of [{trajectoryMemory:0.25,velocityRetention:0.5,layers:9},{trajectoryMemory:0.5,velocityRetention:0.65,layers:9},{trajectoryMemory:0.75,velocityRetention:0.8,layers:11}]){
  const a=buildR5GaltonRanking({...input,...settings}),b=buildR5GaltonRanking({...input,...settings});
  assert.deepEqual(a,b);assert.deepEqual([...a.final].sort((x,y)=>x-y),digits);assert.equal(a.layers.length,a.layerCount+1);
  for(let layer=1;layer<a.layers.length;layer++){const prior=a.layers[layer-1],next=a.layers[layer];for(const d of prior)assert.ok(Math.abs(prior.indexOf(d)-next.indexOf(d))<=1);}
 }
});
test("R5 G4 with zero trajectory memory exactly matches G3 base dynamics",()=>{
 const input={transition:[...digits] as Digit[],complementary:[9,8,7,6,5,4,3,2,1,0] as Digit[],history:Array.from({length:40},(_,i)=>(i%10) as Digit),layers:9};
 assert.deepEqual(buildR5GaltonRanking(input),buildR5GaltonRanking({...input,trajectoryMemory:0,velocityRetention:0.8}));
});
