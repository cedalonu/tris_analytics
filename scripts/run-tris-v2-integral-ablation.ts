#!/usr/bin/env tsx
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildIntegratedPosition } from "../src/research/contour-equilibrium-integration";
import { buildV2AblationRankings } from "../src/research/partial-consensus-v2";
import { pairedDrawInference } from "../src/research/context-pool-selector-inference";
import type { Digit, Pos } from "../src/research-core";

type Row={drawId:number;digits:Digit[]};
const csvPath=resolve(process.argv[2]??"data/canonical/Tris.csv");
const outDir=resolve("reports/v2-integral-ablation");
const raw=await readFile(csvPath,"utf8");
const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const ix=(name:string)=>header.indexOf(name);
if(ix("CONCURSO")<0||[1,2,3,4,5].some(n=>ix("R"+n)<0))throw new Error("CSV requiere CONCURSO y R1-R5; ID se ignora.");
const rows:Row[]=lines.map((line,i)=>{
 const cells=line.split(","),drawId=Number(cells[ix("CONCURSO")]);
 const digits=[1,2,3,4,5].map(n=>Number(cells[ix("R"+n)])) as Digit[];
 if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("Fila inválida "+(i+2));
 return {drawId,digits};
}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<rows.length;i++)if(rows[i].drawId===rows[i-1].drawId)throw new Error("CONCURSO duplicado "+rows[i].drawId);

const minTrain=Math.max(150,Number(process.env.TRIS_V2_MIN_TRAIN??150));
const sampleLimit=Math.max(30,Number(process.env.TRIS_V2_SAMPLE_LIMIT??150));
const poolSizes=[3,5,8],budgets=[2,3,5,8];
const eligible=Array.from({length:Math.max(0,rows.length-minTrain)},(_,o)=>minTrain+o);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,i)=>eligible[Math.floor(i*(eligible.length-1)/(sampleLimit-1))]);
type Metric={tested:number;hits:number;baselineHits:number};
const metrics=new Map<string,Metric>();
const paired=new Map<string,{drawId:number;difference:number}[]>();
for(const i of indices){
 const target=rows[i],drawTotals=new Map<string,{hits:number;baselineHits:number}>();
 for(let p=0;p<5;p++)for(const poolSize of poolSizes){
  const integrated=buildIntegratedPosition(rows.slice(0,i).map(r=>r.digits[p]),p as Pos,poolSize);
  const strategies=buildV2AblationRankings(integrated);
  const baseline=strategies["pool-vote-partial"];
  for(const [name,ranking] of Object.entries(strategies))for(const budget of budgets){
   const key=[poolSize,name,budget].join("|");
   const hit=ranking.slice(0,budget).some(r=>r.digit===target.digits[p]);
   const baselineHit=baseline.slice(0,budget).some(r=>r.digit===target.digits[p]);
   const m=metrics.get(key)??{tested:0,hits:0,baselineHits:0};
   m.tested++;if(hit)m.hits++;if(baselineHit)m.baselineHits++;metrics.set(key,m);
   const d=drawTotals.get(key)??{hits:0,baselineHits:0};
   if(hit)d.hits++;if(baselineHit)d.baselineHits++;drawTotals.set(key,d);
  }
 }
 for(const [key,v] of drawTotals){
  const list=paired.get(key)??[];
  list.push({drawId:target.drawId,difference:(v.hits-v.baselineHits)/5});
  paired.set(key,list);
 }
}
const results=[...metrics.entries()].map(([key,m])=>{
 const [poolSize,strategy,budget]=key.split("|");
 const rate=m.hits/m.tested,baselineRate=m.baselineHits/m.tested;
 const inference=pairedDrawInference(paired.get(key)??[],1000,20261130);
 return {poolSize:Number(poolSize),strategy,budget:Number(budget),...m,hitRate:rate,baselineRate,ida:baselineRate>0?100*rate/baselineRate:null,liftPp:100*(rate-baselineRate),paired:inference};
}).sort((a,b)=>a.poolSize-b.poolSize||a.budget-b.budget||a.strategy.localeCompare(b.strategy));

// Holm adjustment within each pool-size × budget family of tested strategies.
for(const group of new Set(results.map(r=>r.poolSize+"|"+r.budget))){
 const family=results.filter(r=>r.poolSize+"|"+r.budget===group&&r.strategy!=="pool-vote-partial")
  .sort((a,b)=>a.paired.signPermutationP-b.paired.signPermutationP);
 let running=0;
 family.forEach((r,i)=>{
  const adjusted=Math.min(1,(family.length-i)*r.paired.signPermutationP);
  running=Math.max(running,adjusted);
  (r as typeof r & {holmP?:number}).holmP=running;
 });
}
const payload={
 generatedAt:new Date().toISOString(),source:csvPath,sourceSha256:createHash("sha256").update(raw).digest("hex"),
 commit:process.env.GITHUB_SHA??null,draws:rows.length,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,
 minTrain,sampledTargets:indices.length,firstTarget:rows[indices[0]]?.drawId,lastTarget:rows[indices.at(-1)??0]?.drawId,
 poolSizes,budgets,positions:5,results,
 warnings:[
  "Walk-forward cronológico reconstruido; no equivale a predicciones prospectivas congeladas.",
  "El consenso parcial ordena por cantidad de pools que incluyen cada dígito; no exige unanimidad.",
  "Quorum 2/4/7/10 prioriza dígitos que alcanzan ese umbral y luego desempata por votos.",
  "Leave-one-pool-out mide sensibilidad del consenso al retirar un pool; no es una prueba causal independiente.",
  "Contorno Z se separa en nivel, movimiento absoluto y dirección firmada; los resultados son hipótesis de ablation.",
  "La inferencia es pareada por concurso con cinco posiciones agrupadas; p-valores exploratorios ajustados por Holm dentro de cada poolSize×budget.",
  "Los presupuestos son anidados y las estrategias comparten los mismos concursos; no sumar filas como observaciones independientes.",
  "No se evalúa todavía Contorno F multiventana; queda como experimento separado para evitar mezclar señales."
 ]
};
await mkdir(outDir,{recursive:true});
await writeFile(resolve(outDir,"latest.json"),JSON.stringify(payload,null,2)+"\n");
const md=[
 "# TRIS V2 · ablation integral de consenso parcial y contornos","",
 `- Sorteos: ${rows.length} (#${rows[0]?.drawId}–#${rows.at(-1)?.drawId})`,
 `- Objetivos: ${indices.length}; primer/último: #${payload.firstTarget}/#${payload.lastTarget}`,
 `- Pool sizes: ${poolSizes.join(", ")}; presupuestos: ${budgets.join(", ")}; posiciones: 5`,
 `- SHA-256 CSV: ${payload.sourceSha256}`,"",
 "| Pool size | Presupuesto | Estrategia | Aciertos | n | Tasa | Baseline tasa | IDA | Lift pp | IC95% pareado | p | Holm p |",
 "|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
 ...results.map(r=>`| ${r.poolSize} | ${r.budget} | ${r.strategy} | ${r.hits} | ${r.tested} | ${(100*r.hitRate).toFixed(2)}% | ${(100*r.baselineRate).toFixed(2)}% | ${r.ida===null?"—":r.ida.toFixed(1)} | ${r.liftPp.toFixed(2)} | ${(100*r.paired.bootstrap95[0]).toFixed(2)}–${(100*r.paired.bootstrap95[1]).toFixed(2)} pp | ${r.paired.signPermutationP.toFixed(4)} | ${(r as typeof r & {holmP?:number}).holmP?.toFixed(4)??"—"} |`),
 "","## Advertencias",...payload.warnings.map(x=>"- "+x)
].join("\n")+"\n";
await writeFile(resolve(outDir,"latest.md"),md);
const top=results.filter(r=>r.strategy!=="pool-vote-partial").sort((a,b)=>b.liftPp-a.liftPp).slice(0,20).map(r=>({poolSize:r.poolSize,budget:r.budget,strategy:r.strategy,hits:r.hits,tested:r.tested,ida:r.ida,liftPp:r.liftPp,p:r.paired.signPermutationP,holmP:(r as typeof r & {holmP?:number}).holmP}));\nconsole.log(JSON.stringify({draws:rows.length,sampledTargets:indices.length,strategies:new Set(results.map(r=>r.strategy)).size,rows:results.length,outDir,sourceSha256:payload.sourceSha256,top},null,2));
