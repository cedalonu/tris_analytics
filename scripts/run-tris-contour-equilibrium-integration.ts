#!/usr/bin/env tsx
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildIntegratedPosition } from "../src/research/contour-equilibrium-integration";
import type { Digit, Pos } from "../src/research-core";

type Row={drawId:number;digits:Digit[]};
const csvPath=resolve(process.argv[2]??"data/canonical/Tris.csv");
const outDir=resolve("reports/contour-equilibrium-integration");
const lines=(await readFile(csvPath,"utf8")).replace(/^\uFEFF/,"").trim().split(/\r?\n/);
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
const minTrain=Math.max(150,Number(process.env.TRIS_INTEGRATION_MIN_TRAIN??150));
const budgets=[2,3,4,5,6,8,10];
type Metric={tested:number;hits:number};
const metrics=new Map<string,Metric>();
const joint=new Map<number,{tested:number;allFive:number}>();
const add=(key:string,hit:boolean)=>{const m=metrics.get(key)??{tested:0,hits:0};m.tested++;if(hit)m.hits++;metrics.set(key,m);};
for(const budget of budgets){
 const j={tested:0,allFive:0};
 for(let i=minTrain;i<rows.length;i++){
  const target=rows[i],selectedComposite:Digit[][]=[],selectedVotes:Digit[][]=[],selectedFrequency:Digit[][]=[];
  for(let p=0;p<5;p++){
   const prior=rows.slice(0,i).map(r=>r.digits[p]);
   const result=buildIntegratedPosition(prior,p as Pos,budget);
   const winner=target.digits[p];
   const composite=result.ranking.slice(0,budget).map(r=>r.digit);
   const votes=[...result.ranking].sort((a,b)=>b.poolVotes-a.poolVotes||a.digit-b.digit).slice(0,budget).map(r=>r.digit);
   const counts=Array.from({length:10},(_,d)=>({digit:d as Digit,count:prior.filter(x=>x===d).length}));
   const frequency=counts.sort((a,b)=>b.count-a.count||a.digit-b.digit).slice(0,budget).map(r=>r.digit);
   selectedComposite.push(composite);selectedVotes.push(votes);selectedFrequency.push(frequency);
   add(budget+"|R"+(p+1)+"|integrated",composite.includes(winner));
   add(budget+"|R"+(p+1)+"|pool-votes",votes.includes(winner));
   add(budget+"|R"+(p+1)+"|historical-frequency",frequency.includes(winner));
  }
  j.tested++;
  if(selectedComposite.every((set,p)=>set.includes(target.digits[p])))j.allFive++;
 }
 joint.set(budget,j);
}
const records=[...metrics.entries()].map(([key,m])=>{
 const [budget,position,method]=key.split("|");
 return {budget:Number(budget),position,method,tested:m.tested,hits:m.hits,hitRate:m.hits/m.tested,uniformReference:Number(budget)/10};
}).sort((a,b)=>a.budget-b.budget||a.position.localeCompare(b.position)||a.method.localeCompare(b.method));
const jointRecords=[...joint.entries()].map(([budget,m])=>({budget,tested:m.tested,allFive:m.allFive,allFiveRate:m.allFive/m.tested}));
const summary={generatedAt:new Date().toISOString(),source:csvPath,draws:rows.length,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,ignoredFields:["ID"],minTrain,evaluatedDraws:Math.max(0,rows.length-minTrain),budgets,records,jointFivePositionCoverage:jointRecords,methodsCompared:["integrated-14-pool+contour-Z+equilibrium","14-pool-vote-consensus-only","historical-frequency-only"],limitations:["Strict chronological reconstruction: each target uses only earlier rows.","The current 14 pool definitions are preserved; this experiment adds a ranking overlay.","Historical frequencies are a baseline, not a calibrated probability.","Results are exploratory and require holdout and frozen prospective confirmation.","The all-five-position rate is a joint event and should not be inferred from marginal position rates."]};
await mkdir(outDir,{recursive:true});
await writeFile(resolve(outDir,"latest.json"),JSON.stringify(summary,null,2)+"\n");
const md=["# Integración Contorno Z + equilibrio sobre los 14 pools","",`- Sorteos: ${rows.length} (#${rows[0]?.drawId}–#${rows.at(-1)?.drawId})`,`- Entrenamiento mínimo: ${minTrain}; evaluados: ${summary.evaluatedDraws}`,"- ID ignorado; se usan CONCURSO y R1–R5.","- Todos los métodos se reconstruyen cronológicamente con prefijos históricos.","","## Cobertura por posición","", "| Presupuesto | Posición | Método | n | Aciertos | Tasa | Referencia uniforme |","|---:|---|---|---:|---:|---:|---:|",...records.map(r=>`| ${r.budget} | ${r.position} | ${r.method} | ${r.tested} | ${r.hits} | ${(100*r.hitRate).toFixed(2)}% | ${(100*r.uniformReference).toFixed(1)}% |`),"","## Cobertura conjunta de las cinco posiciones","","| Presupuesto por posición | Sorteos | 5/5 cubiertos | Tasa conjunta |","|---:|---:|---:|---:|",...jointRecords.map(r=>`| ${r.budget} | ${r.tested} | ${r.allFive} | ${(100*r.allFiveRate).toFixed(4)}% |`),"","## Limitaciones",...summary.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(outDir,"latest.md"),md);
console.log(md);
