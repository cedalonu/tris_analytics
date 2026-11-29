import test from "node:test";
import assert from "node:assert/strict";
import {buildResearchPool,type ResearchPoolMethod} from "./research-core";

const METHODS:ResearchPoolMethod[]=[
 "balanced","recent-frequency","balanced-80-20","balanced-70-30"
];

function seededHistory(seed:number,length=360):Array<0|1|2|3|4|5|6|7|8|9>{
 let state=seed>>>0;
 const values:Array<0|1|2|3|4|5|6|7|8|9>=[];
 for(let i=0;i<length;i++){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  values.push(((state>>>16)%10) as 0|1|2|3|4|5|6|7|8|9);
 }
 return values;
}

test("Pools 4–7 use distinguishable signals across deterministic histories",()=>{
 const observed=new Map<string,boolean>();
 for(let i=0;i<METHODS.length;i++)for(let j=i+1;j<METHODS.length;j++)observed.set(METHODS[i]+"|"+METHODS[j],false);
 for(let seed=1;seed<=250;seed++){
  const history=seededHistory(seed);
  const outputs=new Map(METHODS.map(method=>[method,buildResearchPool(history,method,6,50)]));
  for(let i=0;i<METHODS.length;i++)for(let j=i+1;j<METHODS.length;j++){
   const a=METHODS[i],b=METHODS[j];
   if(outputs.get(a)!.join(",")!==outputs.get(b)!.join(","))observed.set(a+"|"+b,true);
  }
 }
 for(const [pair,different] of observed)assert.equal(different,true,`No se detectó diferenciación entre ${pair}`);
});

test("las salidas son deterministas, únicas y no usan datos posteriores",()=>{
 const history=seededHistory(90210,240);
 for(const method of METHODS){
  const first=buildResearchPool(history,method,6,50);
  assert.equal(first.length,6);
  assert.equal(new Set(first).size,6);
  assert.deepEqual(buildResearchPool(history,method,6,50),first);
  const withFuture=[...history,9,9,9,9,9];
  assert.deepEqual(buildResearchPool(history,method,6,50),first);
  assert.notDeepEqual(buildResearchPool(withFuture,method,6,50),first);
 }
});
