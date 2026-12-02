#!/usr/bin/env tsx
/** Reproducible R5 G1-G4 walk-forward comparison; mirrors HybridV4Panel ranking logic. */
/** Default horizon is 1000 draws; set TRIS_R5_SAMPLE_LIMIT=100 to reproduce the initial dashboard window. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import {PROPOSAL_KINDS,type AdaptiveProposalOutcome} from "../src/research/adaptive-proposal-meta-selector";
import {buildR5GaltonRanking} from "../src/research/r5-galton-order";
import {importTrisCsv} from "../src/research/data-adapter";
import type {Digit,Pos} from "../src/research-core";

const input=resolve(process.argv[2]??"data/canonical/Tris.csv");
const poolSize=Number(process.env.TRIS_R5_POOL_SIZE??3),budget=Number(process.env.TRIS_R5_BUDGET??5),sampleLimit=Number(process.env.TRIS_R5_SAMPLE_LIMIT??500);
const csv=await readFile(input,"utf8");
const imported=importTrisCsv(csv,"1970-01-01T00:00:00.000Z");
if(imported.validation.errors.length||imported.validation.warnings.some(x=>x.startsWith("draw gap ")))throw Error("Canonical CSV failed validation: "+[...imported.validation.errors,...imported.validation.warnings].slice(0,8).join("; "));
const draws=imported.validation.valid;
if(draws.length<102)throw Error("At least 102 valid consecutive draws are required.");
if(!Number.isInteger(poolSize)||poolSize<1||poolSize>10||!Number.isInteger(budget)||budget<1||budget>10||!Number.isInteger(sampleLimit)||sampleLimit<100||sampleLimit>5000)throw Error("Invalid pool size, budget, or sample limit (100–5000).");
const G2=[
 {id:"G2-A",rankWeight:.5,layers:7,thresholdStart:.25,priority:"alternate" as const},
 {id:"G2-B",rankWeight:.8,layers:11,thresholdStart:.25,priority:"alternate" as const},
 {id:"G2-C",rankWeight:.68,layers:9,thresholdStart:.25,priority:"left-first" as const},
 {id:"G2-D",rankWeight:.68,layers:9,thresholdStart:.25,priority:"right-first" as const},
];
const G3=[
 {id:"G3-A",neighborCoupling:.25,forceDamping:1,layers:9,thresholdStart:.25},
 {id:"G3-B",neighborCoupling:.5,forceDamping:.85,layers:9,thresholdStart:.25},
 {id:"G3-C",neighborCoupling:.75,forceDamping:.7,layers:11,thresholdStart:.2},
];
const G4=[
 {id:"G4-A",trajectoryMemory:.25,velocityRetention:.5,layers:9,thresholdStart:.25},
 {id:"G4-B",trajectoryMemory:.5,velocityRetention:.65,layers:9,thresholdStart:.25},
 {id:"G4-C",trajectoryMemory:.75,velocityRetention:.8,layers:11,thresholdStart:.2},
];
const ds=Array.from({length:10},(_,i)=>i as Digit);
const rankDigits=(scores:number[])=>ds.map(d=>({digit:d,score:scores[d]})).sort((a,b)=>b.score-a.score||a.digit-b.digit).map(x=>x.digit);
function combineRankings(rankings:Digit[][]):Digit[]{const scores=Array(10).fill(0);rankings.forEach(r=>r.forEach((d,i)=>{scores[d]+=10-i;}));return rankDigits(scores);}
function complementaryRanking(pools:Record<string,Digit[]>,consensus:Digit[],size:number):Digit[]{
 const ids=Object.keys(pools).sort(),top=consensus.slice(0,Math.min(3,size));
 const memberships=ds.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const diversity=ds.map(d=>{const member=new Set(ids.filter(id=>pools[id].includes(d)));const sims=top.filter(other=>other!==d).map(other=>{const otherSet=new Set(ids.filter(id=>pools[id].includes(other)));const union=new Set([...member,...otherSet]);let intersection=0;member.forEach(id=>{if(otherSet.has(id))intersection++;});return union.size?intersection/union.size:0;});return sims.length?1-sims.reduce((a,b)=>a+b,0)/sims.length:1;});
 const voteRank=rankDigits(memberships),divRank=rankDigits(diversity),vr=Array(10).fill(0),dr=Array(10).fill(0);
 voteRank.forEach((d,i)=>vr[d]=10-i);divRank.forEach((d,i)=>dr[d]=10-i);
 return rankDigits(ds.map(d=>.7*vr[d]+.3*dr[d]));
}
function strategyRankings(history:Digit[],position:Pos,outcomes:AdaptiveProposalOutcome[],beforeDrawId:number){
 const selection=buildAdaptiveSelection(history,position,poolSize,[budget],{beforeDrawId,outcomes});
 const byKind=new Map(selection.proposals.map(p=>[p.kind,p.ranking.map(x=>x.digit)]));
 const consensus=byKind.get("pool-consensus")??ds,transition=byKind.get("transition")??consensus;
 const complementary=complementaryRanking(selection.base.pools,consensus,poolSize);
 return {transition,complementary,consensus,regime:selection.context.regime,byKind};
}
const start=Math.max(82,draws.length-sampleLimit);
if(start>=draws.length)throw Error("No target draws in extended evaluation window.");
const outcomes:AdaptiveProposalOutcome[]=[];
type Row={drawId:number;actual:Digit;hits:Record<string,boolean>};
const rows:Row[]=[];
for(let index=start;index<draws.length;index++){
 const target=draws[index],history=draws.slice(0,index).map(d=>d.digits[4] as Digit);
 const result=strategyRankings(history,4,outcomes,target.drawId),{transition,complementary,consensus,regime,byKind}=result,actual=target.digits[4] as Digit;
 const ranked:Record<string,Digit[]>={BASE:combineRankings([transition,complementary]).slice(0,5),G1:buildR5GaltonRanking({transition,complementary,history}).final.slice(0,5)};
 for(const v of G2)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,rankDisagreementWeight:v.rankWeight,layers:v.layers,thresholdStart:v.thresholdStart,priority:v.priority}).final.slice(0,5);
 for(const v of G3)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,neighborCoupling:v.neighborCoupling,forceDamping:v.forceDamping,layers:v.layers,thresholdStart:v.thresholdStart}).final.slice(0,5);
 for(const v of G4)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,trajectoryMemory:v.trajectoryMemory,velocityRetention:v.velocityRetention,layers:v.layers,thresholdStart:v.thresholdStart}).final.slice(0,5);
 rows.push({drawId:target.drawId,actual,hits:Object.fromEntries(Object.entries(ranked).map(([id,pool])=>[id,pool.includes(actual)]))});
 const baseline=consensus.includes(actual);
 const pending=PROPOSAL_KINDS.map(kind=>({targetDrawId:target.drawId,position:4,poolSize,budget,regime,kind,hit:(byKind.get(kind)??[]).slice(0,budget).includes(actual),baselineHit:baseline}));outcomes.push(...pending);
}
const discoveryN=Math.floor(rows.length*.5),validationN=Math.floor(rows.length*.25);
const segments=[{id:"discovery",rows:rows.slice(0,discoveryN)},{id:"validation",rows:rows.slice(discoveryN,discoveryN+validationN)},{id:"holdout",rows:rows.slice(discoveryN+validationN)}];
const ids=["BASE","G1",...G2.map(x=>x.id),...G3.map(x=>x.id),...G4.map(x=>x.id)];
const summarize=(segment:typeof segments[number])=>({id:segment.id,n:segment.rows.length,firstDrawId:segment.rows[0]?.drawId??null,lastDrawId:segment.rows.at(-1)?.drawId??null,results:ids.map(id=>{const hits=segment.rows.filter(r=>r.hits[id]).length,base=segment.rows.filter(r=>r.hits.BASE).length;let wins=0,losses=0,ties=0;for(const row of segment.rows){if(row.hits[id]&&!row.hits.BASE)wins++;else if(!row.hits[id]&&row.hits.BASE)losses++;else ties++;}return{id,hits,tested:segment.rows.length,rate:segment.rows.length?hits/segment.rows.length:0,deltaPP:segment.rows.length?100*(hits-base)/segment.rows.length:0,pairedWins:wins,pairedLosses:losses,pairedTies:ties};})});
const sha=createHash("sha256").update(csv).digest("hex");
const output={schemaVersion:1,experiment:"R5 deterministic Galton G1-G4 chronological walk-forward",generatedAt:new Date().toISOString(),source:input,datasetSha256:sha,drawCount:draws.length,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],targetCount:rows.length,targetRange:[rows[0].drawId,rows.at(-1)!.drawId],warmupDraws:start,poolSize,budget,sampleLimit,candidateCount:5,metric:"winning R5 digit included in five candidates",method:"For each target, strategy rankings are built from prior R5 history only. Adaptive outcomes are appended after that target is scored; all methods share the same target draws.",segments:segments.map(summarize),variants:{G2,G3,G4},details:rows,warnings:["Discovery/validation/holdout are chronological 50/25/25 partitions; no variant is tuned in this script.","Holdout is reported separately and must not be used to select parameters.","Historical inclusion rate is not a calibrated probability or guarantee of future outcomes.","BASE is the deterministic Borda combination of Transition + Complementary; G1-G4 use identical inputs and target draws."]};
const dir=resolve("reports/r5-galton-walk-forward");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(n:number)=>n.toFixed(2)+"%";
const md=["# R5 · Galton deterministic walk-forward","", "- Canonical draws: "+draws.length+" (#"+draws[0].drawId+"–#"+draws.at(-1)!.drawId+")","- SHA-256: "+sha,"- Evaluated targets: "+rows.length+" (#"+rows[0].drawId+"–#"+rows.at(-1)!.drawId+")","- Warm-up: "+start+" prior draws; pool "+poolSize+"; budget "+budget+"; five candidates","- Requested evaluation window: "+sampleLimit+" targets (actual: "+rows.length+")","- Metric: inclusion of the actual R5 digit in the five candidates","",...segments.flatMap(s=>{const x=summarize(s);return ["## "+x.id+" · "+x.n+" targets","| Variant | Hits | Rate | Δ vs BASE | Win/Loss/Tie |","|---|---:|---:|---:|---:|",...x.results.map(r=>"| "+r.id+" | "+r.hits+"/"+r.tested+" | "+pct(r.rate*100)+" | "+(r.deltaPP>=0?"+":"")+r.deltaPP.toFixed(2)+" pp | "+r.pairedWins+"/"+r.pairedLosses+"/"+r.pairedTies+" |"),""]}),"## Method and safeguards",...output.warnings.map(x=>"- "+x),"","Parameters G1–G4 are copied from the V4 dashboard definitions; no production proposal or R1–R4 configuration is modified."].join("\n");
await writeFile(resolve(dir,"latest.md"),md+"\n");
console.log(JSON.stringify({drawCount:draws.length,targetCount:rows.length,sha256:sha,segments:output.segments.map(s=>({id:s.id,n:s.n,range:[s.firstDrawId,s.lastDrawId],results:s.results.map(r=>({id:r.id,hits:r.hits,rate:r.rate,deltaPP:r.deltaPP}))})),report:dir},null,2));

// R5 2000-target validation uses the focused workflow configuration.
