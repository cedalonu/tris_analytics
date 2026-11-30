#!/usr/bin/env tsx
import { createHash } from "node:crypto";
import { readFile,mkdir,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildIntegratedPosition } from "../src/research/contour-equilibrium-integration";
import { buildV2AblationRankings } from "../src/research/partial-consensus-v2";
import { buildFrequencyContour } from "../src/research/contour-f";
import type { Digit,Pos } from "../src/research-core";

const file=resolve(process.argv[2]??"data/canonical/Tris.csv");
const raw=await readFile(file,"utf8");
const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const ix=(s:string)=>header.indexOf(s);
if(ix("CONCURSO")<0||[1,2,3,4,5].some(n=>ix("R"+n)<0))throw new Error("CSV requiere CONCURSO y R1-R5; ID se ignora.");
const rows=lines.map((line,i)=>{
 const c=line.split(","),drawId=Number(c[ix("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[ix("R"+n)])) as Digit[];
 if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("Fila inválida "+(i+2));
 return {drawId,digits};
}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<rows.length;i++)if(rows[i].drawId===rows[i-1].drawId)throw new Error("CONCURSO duplicado "+rows[i].drawId);
const minTrain=Math.max(150,Number(process.env.TRIS_F_MIN_TRAIN??150));
const sampleLimit=Math.max(30,Number(process.env.TRIS_F_SAMPLE_LIMIT??150));
const eligible=Array.from({length:Math.max(0,rows.length-minTrain)},(_,i)=>minTrain+i);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,i)=>eligible[Math.floor(i*(eligible.length-1)/(sampleLimit-1))]);
const poolSizes=[3,5,8],budgets=[2,3,5,8],windows=[10,20,50,100];
type M={tested:number;hits:number;baseHits:number};
const metrics=new Map<string,M>();
for(const i of indices)for(let p=0;p<5;p++)for(const poolSize of poolSizes){
 const prior=rows.slice(0,i).map(r=>r.digits[p]),winner=rows[i].digits[p];
 const integrated=buildIntegratedPosition(prior,p as Pos,poolSize);
 const base=buildV2AblationRankings(integrated);
 const f=buildFrequencyContour(prior,windows);
 const z=base["z-level+movement"].map(r=>r.digit);
 const pool=base["pool-vote-partial"].map(r=>r.digit);
 const toScore=(ranking:Digit[])=>{const s=Array(10).fill(0);ranking.forEach((d,j)=>s[d]=9-j);return s;};
 const combine=(parts:Digit[][],weights:number[])=>{
  const scores=parts.map(toScore);
  return Array.from({length:10},(_,d)=>({d:d as Digit,s:scores.reduce((a,x,j)=>a+x[d]*weights[j],0)}))
   .sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
 };
 const strategies:Record<string,Digit[]>={
  "pool-consensus-baseline":pool,
  "z-only":z,
  "f-level":f.rankings["f-level"],
  "f-warming":f.rankings["f-warming"],
  "f-persistence":f.rankings["f-persistence"],
  "f-multiscale":f.rankings["f-multiscale"],
  "z+f":combine([z,f.rankings["f-multiscale"]],[0.5,0.5]),
  "pools+z+f":combine([pool,z,f.rankings["f-multiscale"]],[0.4,0.3,0.3])
 };
 for(const [name,ranking] of Object.entries(strategies))for(const budget of budgets){
  const key=[poolSize,budget,name].join("|"),m=metrics.get(key)??{tested:0,hits:0,baseHits:0};
  m.tested++;if(ranking.slice(0,budget).includes(winner))m.hits++;
  if(pool.slice(0,budget).includes(winner))m.baseHits++;
  metrics.set(key,m);
 }
}
const results=[...metrics.entries()].map(([key,m])=>{
 const [poolSize,budget,strategy]=key.split("|"),rate=m.hits/m.tested,base=m.baseHits/m.tested;
 return {poolSize:Number(poolSize),budget:Number(budget),strategy,...m,hitRate:rate,baselineRate:base,ida:base?100*rate/base:null,liftPp:100*(rate-base)};
}).sort((a,b)=>a.poolSize-b.poolSize||a.budget-b.budget||a.strategy.localeCompare(b.strategy));
const payload={generatedAt:new Date().toISOString(),source:file,sourceSha256:createHash("sha256").update(raw).digest("hex"),commit:process.env.GITHUB_SHA??null,draws:rows.length,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,minTrain,sampledTargets:indices.length,firstTarget:rows[indices[0]]?.drawId,lastTarget:rows[indices.at(-1)??0]?.drawId,poolSizes,budgets,positions:5,windows,results,limitations:[
 "Chronological historical reconstruction; not frozen prospective evidence.",
 "Each target uses only earlier results. Frequency F is compared independently and in combinations with Z and the 14-pool partial consensus.",
 "IDA is relative to partial pool-consensus baseline at the same pool size and budget; it is not a probability.",
 "Nested budgets and shared targets are dependent; do not treat rows as independent observations.",
 "F scores are exploratory and require null controls, block robustness, paired draw inference, multiplicity correction and prospective confirmation before promotion."
]};
const out=resolve("reports/contour-f-ablation");await mkdir(out,{recursive:true});
await writeFile(resolve(out,"latest.json"),JSON.stringify(payload,null,2)+"\n");
const md=["# TRIS · Contorno F multiescala y ablación Z/F","",`- Sorteos: ${rows.length} (#${rows[0]?.drawId}–#${rows.at(-1)?.drawId})`,`- Objetivos cronológicos: ${indices.length} (#${payload.firstTarget}–#${payload.lastTarget})`,`- Ventanas F: ${windows.join(", ")}; pool sizes: ${poolSizes.join(", ")}; presupuestos: ${budgets.join(", ")}`,`- SHA-256 CSV: ${payload.sourceSha256}`,"","| Pool | Presupuesto | Estrategia | Aciertos | n | Tasa | Baseline | IDA | Lift pp |","|---:|---:|---|---:|---:|---:|---:|---:|---:|",...results.map(r=>`| ${r.poolSize} | ${r.budget} | ${r.strategy} | ${r.hits} | ${r.tested} | ${(100*r.hitRate).toFixed(2)}% | ${(100*r.baselineRate).toFixed(2)}% | ${r.ida===null?"—":r.ida.toFixed(1)} | ${r.liftPp.toFixed(2)} |`),"","## Limitaciones",...payload.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(out,"latest.md"),md);
const top=results.filter(r=>r.strategy!=="pool-consensus-baseline").sort((a,b)=>b.liftPp-a.liftPp).slice(0,20);\nconsole.log(JSON.stringify({draws:rows.length,sampledTargets:indices.length,rows:results.length,sourceSha256:payload.sourceSha256,top},null,2));
