#!/usr/bin/env tsx
/**
 * Frozen prospective R1 Adaptativa ledger.
 * Run against a validated canonical CSV after each official source refresh.
 * It resolves old forecasts and freezes only the next unseen contest.
 */
import { readFile, mkdir, appendFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { buildAdaptiveSelection } from "../src/research/adaptive-selection-engine";
import type { Digit, Pos } from "../src/research-core";

type Draw = { drawId:number; digits:Digit[]; date?:string };
type Forecast = {
  schemaVersion:1; protocol:"phase-5-prospective-r1-adaptive-v1";
  forecastId:string; targetDrawId:number; generatedAt:string;
  historyThroughDrawId:number; historyCount:number; historySha256:string;
  sourceSha256:string; engineCommit:string; config:string;
  prediction:Digit; priorMode:Digit;
};
type Result = Forecast & {
  resolvedAt:string; actual:Digit; actualDate?:string;
  candidateHit:boolean; priorModeHit:boolean;
};
const csvPath=resolve(process.argv[2]??"data/canonical/Tris.csv");
const ledger=resolve(process.argv[3]??"data/prospective-r1-adaptive");
const csv=await readFile(csvPath,"utf8");
const sourceSha256=createHash("sha256").update(csv).digest("hex");
const imported=importTrisCsv(csv);
if(imported.validation.errors.length) throw new Error("CSV validation failed: "+imported.validation.errors.slice(0,10).join("; "));
const gaps=imported.validation.warnings.filter(x=>x.startsWith("draw gap "));
if(gaps.length) throw new Error("CSV has contest gaps: "+gaps.slice(0,10).join("; "));
const draws=imported.validation.valid as Draw[];
if(draws.length<400) throw new Error("At least 400 validated historical draws are required.");
for(let i=1;i<draws.length;i++) if(draws[i].drawId!==draws[i-1].drawId+1) throw new Error("History is not contiguous.");
await mkdir(ledger,{recursive:true});
const forecastsPath=resolve(ledger,"forecasts.jsonl"),resultsPath=resolve(ledger,"results.jsonl");
async function readLines<T>(path:string):Promise<T[]> {
 try { const s=await readFile(path,"utf8"); return s.split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x) as T); }
 catch(e) { if((e as NodeJS.ErrnoException).code==="ENOENT") return []; throw e; }
}
const forecasts=await readLines<Forecast>(forecastsPath), results=await readLines<Result>(resultsPath);
const forecastIds=new Set<string>(),targetIds=new Set<number>(),resultIds=new Set<string>();
for(const f of forecasts){if(forecastIds.has(f.forecastId))throw new Error("Duplicate forecastId in ledger.");forecastIds.add(f.forecastId);if(targetIds.has(f.targetDrawId))throw new Error("Multiple forecasts for same target draw.");targetIds.add(f.targetDrawId);}
for(const r of results){if(resultIds.has(r.forecastId))throw new Error("Duplicate resolution in ledger.");resultIds.add(r.forecastId);}
const byId=new Map(draws.map(d=>[d.drawId,d]));
const stamp=new Date().toISOString();
const newlyResolved:Result[]=[];
for(const f of forecasts){
 if(resultIds.has(f.forecastId)) continue;
 const actual=byId.get(f.targetDrawId);
 if(!actual) continue;
 if(actual.drawId<=f.historyThroughDrawId) throw new Error("Outcome is not after frozen history.");
 newlyResolved.push({...f,resolvedAt:stamp,actual:actual.digits[0],actualDate:actual.date,candidateHit:f.prediction===actual.digits[0],priorModeHit:f.priorMode===actual.digits[0]});
}
if(newlyResolved.length) await appendFile(resultsPath,newlyResolved.map(x=>JSON.stringify(x)).join("\n")+"\n");
const latest=draws.at(-1)!;
const targetDrawId=latest.drawId+1;
let newForecast:Forecast|null=null;
if(!targetIds.has(targetDrawId)){
 const position=0 as Pos, history=draws.map(d=>d.digits[position]);
 const globalCounts=Array(10).fill(0); for(const d of draws) globalCounts[d.digits[0]]++;
 const result=buildAdaptiveSelection(history.slice(-400),position,3,[1],{
   beforeDrawId:targetDrawId,outcomes:[],globalCounts,historyCount:draws.length,
   selectorOptions:{skipValidation:true}
 });
 const proposal=result.proposals.find(x=>x.kind==="adaptive");
 if(!proposal?.ranking[0]) throw new Error("Adaptive R1 rank-1 proposal unavailable.");
 const max=Math.max(...globalCounts),priorMode=globalCounts.indexOf(max) as Digit;
 const prediction=proposal.ranking[0].digit;
 const historySha256=createHash("sha256").update(draws.map(d=>d.drawId+"|"+d.digits.join("")+"|"+(d.date??"")).join("\n")+"\n").digest("hex");
 const config="buildAdaptiveSelection(position=R1,poolSize=3,budgets=[1],historyWindow=400,metaOutcomes=[],globalCounts=all-prior-draws,tieBreak=lowest-digit)";
 const engineCommit=process.env.GITHUB_SHA??"local-unpinned";
 const identity=[ "phase-5-prospective-r1-adaptive-v1",targetDrawId,stamp,historySha256,sourceSha256,engineCommit,config,prediction,priorMode ].join("|");
 newForecast={schemaVersion:1,protocol:"phase-5-prospective-r1-adaptive-v1",forecastId:createHash("sha256").update(identity).digest("hex"),targetDrawId,generatedAt:stamp,historyThroughDrawId:latest.drawId,historyCount:draws.length,historySha256,sourceSha256,engineCommit,config,prediction,priorMode};
 await appendFile(forecastsPath,JSON.stringify(newForecast)+"\n");
}
const allResults=[...results,...newlyResolved];
const primary=allResults.length, hits=allResults.filter(x=>x.candidateHit).length, modeHits=allResults.filter(x=>x.priorModeHit).length;
const report={schemaVersion:1,protocol:"phase-5-prospective-r1-adaptive-v1",updatedAt:stamp,sourceSha256,latestObservedDrawId:latest.drawId,latestObservedDate:latest.date??null,targetNextDrawId:targetDrawId,forecastCount:forecasts.length+(newForecast?1:0),resolvedCount:primary+newlyResolved.length,unresolvedCount:forecasts.length+(newForecast?1:0)-(primary+newlyResolved.length),candidate:{hits,n:primary,rate:primary?hits/primary:null},priorMode:{hits:modeHits,n:primary,rate:primary?modeHits/primary:null},newlyResolved:newlyResolved.length,newForecast:newForecast?{targetDrawId:newForecast.targetDrawId,prediction:newForecast.prediction,priorMode:newForecast.priorMode,forecastId:newForecast.forecastId,generatedAt:newForecast.generatedAt}:null,integrity:{appendOnly:true,contiguousHistory:true,forecastBeforeOutcome:true}};
await writeFile(resolve(ledger,"latest.json"),JSON.stringify(report,null,2)+"\n");
await writeFile(resolve(ledger,"latest.md"),[
 "# Prospective R1 Adaptativa — ledger",
 "",
 "- Sorteo histórico de corte: "+latest.drawId,
 "- Próximo sorteo objetivo: "+targetDrawId,
 "- Pronósticos congelados: "+report.forecastCount,
 "- Resultados conciliados: "+report.resolvedCount,
 "- Pendientes: "+report.unresolvedCount,
 "- Aciertos R1: "+hits+"/"+primary+(primary?" ("+(100*hits/primary).toFixed(2)+"%)":""),
 "- Modo previo: "+modeHits+"/"+primary+(primary?" ("+(100*modeHits/primary).toFixed(2)+"%)":""),
 "- SHA-256 fuente: "+sourceSha256,
 "- Actualizado: "+stamp,
 "",
 "Los acumulados son descriptivos hasta completar los 2,000 sorteos predefinidos. No se realiza prueba intermedia."
].join("\n")+"\n");
console.log(JSON.stringify(report,null,2));
