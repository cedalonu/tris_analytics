import {test} from "node:test";import assert from "node:assert/strict";import {buildProspectivePerformanceReport} from "./prospective-performance";import type {FrozenForecast,ResolvedForecast} from "./intuition-prospective";
const f=(id:string,target:number,config='{"family":"pool-ranking","position":0,"method":"recent-frequency","poolSize":3,"window":20}'):FrozenForecast=>({schemaVersion:1,forecastId:id,candidateId:"c"+id,family:"pool-ranking",frozenConfig:config,targetDrawId:target,generatedAt:"2026-01-01T10:00:00Z",historyThroughDrawId:target-1,historySha256:"a".repeat(64),prediction:["1","2"],baseline:["2","3"]});
const r=(x:FrozenForecast,c:boolean,b:boolean):ResolvedForecast=>({...x,resolvedAt:"2026-01-01T11:00:00Z",actual:"12345",candidateHit:c,baselineHit:b});
test("phase 43 groups by exact family and frozen configuration",()=>{const a=f("a",101),b=f("b",102),c=f("c",103,'{"family":"pool-ranking","position":1,"method":"recent-frequency","poolSize":3,"window":20}');const out=buildProspectivePerformanceReport([a,b,c],[r(a,true,false),r(b,false,true)]);assert.equal(out.groups.length,2);assert.equal(out.summary.pendingRecords,1);assert.equal(out.groups[0].resolved+out.groups[1].resolved,2);});
test("phase 43 reports paired wins, losses, ties and Wilson intervals",()=>{const a=f("a",101),b=f("b",102),c=f("c",103);const g=buildProspectivePerformanceReport([a,b,c],[r(a,true,false),r(b,false,true),r(c,true,true)]).groups[0];assert.equal(g.candidateOnlyWins,1);assert.equal(g.baselineOnlyWins,1);assert.equal(g.ties,1);assert.equal(g.pairedDifference,0);assert.ok(g.candidateWilson&&g.candidateWilson.lower<=2/3&&g.candidateWilson.upper>=2/3);});
test("phase 43 ignores duplicate and mismatched resolutions without inflating evidence",()=>{const a=f("a",101),wrong={...r(a,true,false),targetDrawId:102};const out=buildProspectivePerformanceReport([a,a],[r(a,true,false),r(a,true,false),wrong]);assert.equal(out.summary.duplicateForecastIds,1);assert.equal(out.summary.duplicateOrMismatchedResolutions,2);assert.equal(out.summary.resolvedRecords,1);assert.equal(out.groups[0].resolved,1);});
test("phase 43 keeps an empty evidence group descriptive rather than inventing a rate",()=>{const a=f("a",101);const g=buildProspectivePerformanceReport([a],[]).groups[0];assert.equal(g.resolved,0);assert.equal(g.candidateRate,null);assert.equal(g.candidateWilson,null);assert.equal(g.pending,1);});

test("ICT groups five resolved position forecasts into proposals and preserves zero-hit proposals",()=>{
 const forecasts:FrozenForecast[]=[];
 const resolutions:ResolvedForecast[]=[];
 for(let position=0;position<5;position++){
  const x=f("ict-"+position,501,JSON.stringify({family:"pool-ranking",position,method:"recent-frequency",poolSize:3,window:20}));
  forecasts.push(x);resolutions.push(r(x,position===0,false));
 }
 const out=buildProspectivePerformanceReport(forecasts,resolutions);
 assert.equal(out.characterization.summary.completeProposals,1);
 assert.equal(out.characterization.summary.exactReconstructions,0);
 assert.equal(out.characterization.summary.exactReconstructionRate,0);
 assert.equal(out.characterization.summary.expectedRandomICTPercent,20);
 assert.ok(Math.abs(out.characterization.summary.expectedRandomExactReconstructions-0.00032)<1e-12);
 assert.equal(out.characterization.summary.meanCandidateSpaceSize,32);
 assert.deepEqual(out.characterization.summary.positions.map(x=>x.hits),[1,0,0,0,0]);
 assert.equal(out.characterization.byContest.length,1);assert.equal(out.characterization.byContest[0].targetDrawId,501);assert.deepEqual(out.characterization.byContest[0].hitsByProposal,[1]);assert.equal(out.characterization.byContest[0].exactReconstructions,0);assert.equal(out.characterization.byContest[0].expectedRandomExactReconstructions,0.00032000000000000013);assert.deepEqual(out.characterization.byContest[0].candidateSpaceSizes,[32]);
});
test("ICT excludes incomplete or unresolved position cohorts rather than inventing density",()=>{
 const forecasts:FrozenForecast[]=[];
 const resolutions:ResolvedForecast[]=[];
 for(let position=0;position<4;position++){
  const x=f("partial-"+position,502,JSON.stringify({family:"pool-ranking",position,method:"recent-frequency",poolSize:3,window:20}));
  forecasts.push(x);resolutions.push(r(x,true,false));
 }
 const fifth=f("pending-4",502,JSON.stringify({family:"pool-ranking",position:4,method:"recent-frequency",poolSize:3,window:20}));
 forecasts.push(fifth);
 const out=buildProspectivePerformanceReport(forecasts,resolutions);
 assert.equal(out.characterization.summary.completeProposals,0);
 assert.equal(out.characterization.summary.pendingProposals,1);
 assert.deepEqual(out.characterization.byContest,[]);
});

test("ICT reconstruction counts a complete five-position match separately from positional density",()=>{
 const forecasts:FrozenForecast[]=[];const resolutions:ResolvedForecast[]=[];
 for(let position=0;position<5;position++){
  const x=f("exact-"+position,503,JSON.stringify({family:"pool-ranking",position,method:"recent-frequency",poolSize:3,window:20}));
  forecasts.push(x);resolutions.push(r(x,true,false));
 }
 const out=buildProspectivePerformanceReport(forecasts,resolutions);
 assert.equal(out.characterization.summary.completeProposals,1);
 assert.equal(out.characterization.summary.exactReconstructions,1);
 assert.equal(out.characterization.summary.exactReconstructionRate,1);
 assert.equal(out.characterization.summary.expectedRandomICTPercent,20);
 assert.ok(Math.abs(out.characterization.summary.expectedRandomExactReconstructions-0.00032)<1e-12);
 assert.ok(Math.abs((out.characterization.summary.exactReconstructionLift??0)-3125)<1e-8);
 assert.ok(out.characterization.summary.positions.every(x=>x.rate===1&&x.expectedRandomRate===0.2));
 assert.equal(out.characterization.byContest.length,1);assert.equal(out.characterization.byContest[0].targetDrawId,503);assert.deepEqual(out.characterization.byContest[0].hitsByProposal,[5]);assert.equal(out.characterization.byContest[0].exactReconstructions,1);assert.ok(Math.abs(out.characterization.byContest[0].expectedRandomExactReconstructions-0.00032)<1e-12);assert.deepEqual(out.characterization.byContest[0].candidateSpaceSizes,[32]);
});
