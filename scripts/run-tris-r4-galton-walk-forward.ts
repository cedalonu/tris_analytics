#!/usr/bin/env tsx
/** R4 deterministic Galton G1-G4 chronological walk-forward comparison. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import {PROPOSAL_KINDS,type AdaptiveProposalOutcome} from "../src/research/adaptive-proposal-meta-selector";
import {buildR4GaltonRanking} from "../src/research/r4-galton-order";
import {importTrisCsv} from "../src/research/data-adapter";
import type {Digit} from "../src/research-core";
const input=resolve(process.argv[2]??"data/canonical/Tris.csv");
const poolSize=Number(process.env.TRIS_R4_POOL_SIZE??3),budget=Number(process.env.TRIS_R4_BUDGET??5),sampleLimit=Number(process.env.TRIS_R4_SAMPLE_LIMIT??2000),endOffset=Number(process.env.TRIS_R4_END_OFFSET??0);
const csv=await readFile(input,"utf8"),imported=importTrisCsv(csv,"1970-01-01T00:00:00.000Z");
if(imported.validation.errors.length||imported.validation.warnings.some(x=>x.startsWith("draw gap ")))throw Error("Canonical CSV failed validation: "+[...imported.validation.errors,...imported.validation.warnings].slice(0,8).join("; "));
const draws=imported.validation.valid;
if(draws.length<102)throw Error("At least 102 valid consecutive draws are required.");
if(!Number.isInteger(poolSize)||poolSize<1||poolSize>10||!Number.isInteger(budget)||budget<1||budget>10||!Number.isInteger(sampleLimit)||sampleLimit<100||sampleLimit>5000||!Number.isInteger(endOffset)||endOffset<0||endOffset>draws.length-102)throw Error("Invalid pool size, budget, sample limit, or end offset.");
const G2=[{id:"G2-A",rankDisagreementWeight:.5,layers:7,thresholdStart:.25,priority:"alternate" as const},{id:"G2-B",rankDisagreementWeight:.8,layers:11,thresholdStart:.25,priority:"alternate" as const},{id:"G2-C",rankDisagreementWeight:.68,layers:9,thresholdStart:.25,priority:"left-first" as const},{id:"G2-D",rankDisagreementWeight:.68,layers:9,thresholdStart:.25,priority:"right-first" as const}];
const G3=[{id:"G3-A",neighborCoupling:.25,forceDamping:1,layers:9,thresholdStart:.25},{id:"G3-B",neighborCoupling:.5,forceDamping:.85,layers:9,thresholdStart:.25},{id:"G3-C",neighborCoupling:.75,forceDamping:.7,layers:11,thresholdStart:.2}];
const G4=[{id:"G4-A",trajectoryMemory:.25,velocityRetention:.5,layers:9,thresholdStart:.25},{id:"G4-B",trajectoryMemory:.5,velocityRetention:.65,layers:9,thresholdStart:.25},{id:"G4-C",trajectoryMemory:.75,velocityRetention:.8,layers:11,thresholdStart:.2}];
// G5 isolates the interaction between G2-B rank force and G4 trajectory memory.
const G5=[{id:"G5-A",rankDisagreementWeight:.8,trajectoryMemory:.25,velocityRetention:.5,layers:11,thresholdStart:.25},{id:"G5-B",rankDisagreementWeight:.8,trajectoryMemory:.5,velocityRetention:.65,layers:11,thresholdStart:.25},{id:"G5-C",rankDisagreementWeight:.8,trajectoryMemory:.75,velocityRetention:.8,layers:11,thresholdStart:.25}];
const end=draws.length-endOffset,start=Math.max(82,end-sampleLimit);if(start>=end)throw Error("No target draws in evaluation window.");
const outcomes:AdaptiveProposalOutcome[]=[];
type Row={drawId:number;actual:Digit;hits:Record<string,boolean>};const rows:Row[]=[];
for(let index=start;index<end;index++){
 const target=draws[index],history=draws.slice(0,index).map(d=>d.digits[3] as Digit);
 const selection=buildAdaptiveSelection(history,3,poolSize,[budget],{beforeDrawId:target.drawId,outcomes});
 const continuity=selection.proposals.find(p=>p.kind==="continuity")?.ranking.map(x=>x.digit)??Array.from({length:10},(_,i)=>i as Digit);
 const actual=target.digits[3] as Digit;
 const ranked:Record<string,Digit[]>={BASE:continuity.slice(0,5),G1:buildR4GaltonRanking({continuity,history}).final.slice(0,5)};
 for(const v of G2)ranked[v.id]=buildR4GaltonRanking({continuity,history,...v}).final.slice(0,5);
 for(const v of G3)ranked[v.id]=buildR4GaltonRanking({continuity,history,...v}).final.slice(0,5);
 for(const v of G4)ranked[v.id]=buildR4GaltonRanking({continuity,history,...v}).final.slice(0,5);
 for(const v of G5)ranked[v.id]=buildR4GaltonRanking({continuity,history,...v}).final.slice(0,5);
 rows.push({drawId:target.drawId,actual,hits:Object.fromEntries(Object.entries(ranked).map(([id,pool])=>[id,pool.includes(actual)]))});
 const baseline=continuity.slice(0,budget).includes(actual);
 const pending=PROPOSAL_KINDS.map(kind=>({targetDrawId:target.drawId,position:3 as const,poolSize,budget,regime:selection.context.regime,kind,hit:(selection.proposals.find(p=>p.kind===kind)?.ranking.slice(0,budget).some(x=>x.digit===actual)??false),baselineHit:baseline}));
 outcomes.push(...pending);
}
const discoveryN=Math.floor(rows.length*.5),validationN=Math.floor(rows.length*.25);
const segments=[{id:"discovery",rows:rows.slice(0,discoveryN)},{id:"validation",rows:rows.slice(discoveryN,discoveryN+validationN)},{id:"holdout",rows:rows.slice(discoveryN+validationN)}];
const ids=["BASE","G1",...G2.map(x=>x.id),...G3.map(x=>x.id),...G4.map(x=>x.id),...G5.map(x=>x.id)];
const summarize=(s:typeof segments[number])=>({id:s.id,n:s.rows.length,firstDrawId:s.rows[0]?.drawId??null,lastDrawId:s.rows.at(-1)?.drawId??null,results:ids.map(id=>{const hits=s.rows.filter(r=>r.hits[id]).length,base=s.rows.filter(r=>r.hits.BASE).length;let wins=0,losses=0,ties=0;for(const r of s.rows){if(r.hits[id]&&!r.hits.BASE)wins++;else if(!r.hits[id]&&r.hits.BASE)losses++;else ties++;}return{id,hits,tested:s.rows.length,rate:s.rows.length?hits/s.rows.length:0,deltaPP:s.rows.length?100*(hits-base)/s.rows.length:0,pairedWins:wins,pairedLosses:losses,pairedTies:ties};})});
const sha=createHash("sha256").update(csv).digest("hex"),report={schemaVersion:1,experiment:"R4 deterministic Galton G1-G5 chronological walk-forward",datasetSha256:sha,drawCount:draws.length,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],targetCount:rows.length,targetRange:[rows[0].drawId,rows.at(-1)!.drawId],warmupDraws:start,poolSize,budget,sampleLimit,sampleEndOffset:endOffset,candidateCount:5,metric:"actual R4 digit included in five candidates",method:"R4 Continuity ranking is the starting order; historical persistence and recent-vs-prior momentum produce deterministic Galton forces. G5 combines G2-B rank-force weight (.8, 11 layers) with three G4 trajectory-memory strengths. Each target uses only prior R4 history; outcomes are appended after scoring.",segments:segments.map(summarize),variants:{G2,G3,G4,G5},details:rows,warnings:["Chronological Discovery/Validation/Holdout split 50/25/25; no tuning on Holdout.","BASE is the unchanged Continuity top five; every Galton variant uses the same target draws and budget.","The R4 digit is digits[3] (fourth position); R1, R2, R3 and R5 are not modified.","Historical inclusion rate is not a calibrated probability or guarantee."]};
const dir=resolve("reports/r4-galton-walk-forward");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(report,null,2)+"\n");
const pct=(n:number)=> (100*n).toFixed(2)+"%";
const md=["# R4 · Galton deterministic walk-forward","",`- Draws: ${draws.length} (#${draws[0].drawId}–#${draws.at(-1)!.drawId})`,`- SHA-256: ${sha}`,`- Targets: ${rows.length} (#${rows[0].drawId}–#${rows.at(-1)!.drawId})`,`- Warm-up: ${start}; pool ${poolSize}; budget ${budget}; five candidates`,"","| Segment | Variant | Hits | Rate | Δ vs BASE | W/L/T |","|---|---|---:|---:|---:|---:|",...segments.flatMap(s=>summarize(s).results.map(r=>`| ${s.id} | ${r.id} | ${r.hits}/${r.tested} | ${pct(r.rate)} | ${r.deltaPP>=0?"+":""}${r.deltaPP.toFixed(2)} pp | ${r.pairedWins}/${r.pairedLosses}/${r.pairedTies} |`)), "", "## Safeguards",...report.warnings.map(x=>"- "+x)].join("\n");
await writeFile(resolve(dir,"latest.md"),md+"\n");
console.log(JSON.stringify({drawCount:draws.length,targetCount:rows.length,sha256:sha,segments:report.segments.map(s=>({id:s.id,n:s.n,range:[s.firstDrawId,s.lastDrawId],results:s.results.map(r=>({id:r.id,hits:r.hits,rate:r.rate,deltaPP:r.deltaPP,pairedWins:r.pairedWins,pairedLosses:r.pairedLosses,pairedTies:r.pairedTies}))})),report:dir},null,2));
