#!/usr/bin/env tsx
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildAdaptiveSelection, type ProposalKind } from "../src/research/adaptive-selection-engine";
import type { AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import {pairedDrawInference} from "../src/research/context-pool-selector-inference";
import type { Digit, Pos } from "../src/research-core";

type Row={drawId:number;digits:Digit[]};
const csvPath=resolve(process.argv[2]??"data/canonical/Tris.csv");
const outDir=resolve("reports/adaptive-selection-engine");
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
const minTrain=Math.max(150,Number(process.env.TRIS_ADAPTIVE_MIN_TRAIN??150));
const sampleLimit=Math.max(30,Number(process.env.TRIS_ADAPTIVE_SAMPLE_LIMIT??150));
const poolSizes=[3,5,8],budgets=[2,3,5,8,10];
const eligible=Array.from({length:Math.max(0,rows.length-minTrain)},(_,offset)=>minTrain+offset);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,i)=>eligible[Math.floor(i*(eligible.length-1)/(sampleLimit-1))]);
type Metric={tested:number;hits:number};
const metrics=new Map<string,Metric>(),regimes=new Map<string,number>();
const metaOutcomes:AdaptiveProposalOutcome[]=[];
const pairedDifferences=new Map<string,{drawId:number;difference:number}[]>();
const metaWeightSums=new Map<string,{sum:number;count:number;scopes:Record<string,number>}>();
const kinds:ProposalKind[]=["adaptive","continuity","transition","equilibrium","pool-consensus"];
for(const i of indices){
 const prior=rows.slice(0,i),target=rows[i];
 const pendingOutcomes:AdaptiveProposalOutcome[]=[];
 const drawHitCounts=new Map<string,{variant:number;baseline:number}>();
 for(let p=0;p<5;p++){
  for(const poolSize of poolSizes){
   const result=buildAdaptiveSelection(prior.map(r=>r.digits[p]),p as Pos,poolSize,budgets,{beforeDrawId:target.drawId,outcomes:metaOutcomes});
   const regimeKey=poolSize+"|"+result.context.regime;
   regimes.set(regimeKey,(regimes.get(regimeKey)??0)+1);
   for(const budget of budgets){
    const baseline=result.proposals.find(proposal=>proposal.kind==="pool-consensus")!;
    const baselineHit=baseline.ranking.slice(0,budget).some(row=>row.digit===target.digits[p]);
    for(const proposal of result.proposals){
     const hit=proposal.ranking.slice(0,budget).some(row=>row.digit===target.digits[p]);
     const key=[poolSize,proposal.kind,budget].join("|");
     const metric=metrics.get(key)??{tested:0,hits:0};
     metric.tested++;if(hit)metric.hits++;
     metrics.set(key,metric);
     const paired=drawHitCounts.get(key)??{variant:0,baseline:0};
     if(hit)paired.variant++;if(baselineHit)paired.baseline++;
     drawHitCounts.set(key,paired);
     pendingOutcomes.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:result.context.regime,kind:proposal.kind,hit,baselineHit});
    }
    const mixture=result.metaBudgets.find(item=>item.size===budget)!;
    for(const kind of ["adaptive","continuity","transition","equilibrium","pool-consensus"] as ProposalKind[]){
     const weightKey=[poolSize,budget,kind].join("|");
     const aggregate=metaWeightSums.get(weightKey)??{sum:0,count:0,scopes:{}};
     aggregate.sum+=mixture.meta.weights[kind];aggregate.count++;
     aggregate.scopes[mixture.meta.evidenceScope]=(aggregate.scopes[mixture.meta.evidenceScope]??0)+1;
     metaWeightSums.set(weightKey,aggregate);
    }
    const mixtureHit=mixture.digits.includes(target.digits[p]);
    const mixtureKey=[poolSize,"meta-mixture",budget].join("|");
    const mixtureMetric=metrics.get(mixtureKey)??{tested:0,hits:0};
    mixtureMetric.tested++;if(mixtureHit)mixtureMetric.hits++;
    metrics.set(mixtureKey,mixtureMetric);
    const mixturePaired=drawHitCounts.get(mixtureKey)??{variant:0,baseline:0};
    if(mixtureHit)mixturePaired.variant++;if(baselineHit)mixturePaired.baseline++;
    drawHitCounts.set(mixtureKey,mixturePaired);
   }
  }
 }
 for(const [key,value] of drawHitCounts){
  const rowsForKey=pairedDifferences.get(key)??[];
  rowsForKey.push({drawId:target.drawId,difference:(value.variant-value.baseline)/5});
  pairedDifferences.set(key,rowsForKey);
 }
 metaOutcomes.push(...pendingOutcomes);
}
const pairedInferenceSummary=[...pairedDifferences.entries()].map(([key,values])=>({key,...pairedDrawInference(values,1000,20261129)}));
const pairedByKey=new Map(pairedInferenceSummary.map(row=>[row.key,row]));
const wilson=(hits:number,n:number)=>{
 if(!n)return {low:null,high:null};
 const z=1.959963984540054,ph=hits/n,den=1+z*z/n;
 const center=(ph+z*z/(2*n))/den,half=z*Math.sqrt(ph*(1-ph)/n+z*z/(4*n*n))/den;
 return {low:center-half,high:center+half};
};
const results=[...metrics.entries()].map(([key,m])=>{
 const [poolSize,proposal,budget]=key.split("|"),ci=wilson(m.hits,m.tested);
 const baseline=metrics.get([poolSize,"pool-consensus",budget].join("|"));
 const baselineHitRate=baseline&&baseline.tested?baseline.hits/baseline.tested:null;
 const hitRate=m.tested?m.hits/m.tested:null;
 return {poolSize:Number(poolSize),proposal,budget:Number(budget),...m,hitRate,baselineHits:baseline?.hits??null,baselineTested:baseline?.tested??null,baselineHitRate,ida:baselineHitRate&&hitRate!==null?100*hitRate/baselineHitRate:null,idaDifferencePp:baselineHitRate!==null&&hitRate!==null?100*(hitRate-baselineHitRate):null,uniformReference:Number(budget)/10,ci95:ci,pairedVsPoolConsensus:pairedByKey.get(key)??null};
}).sort((a,b)=>a.poolSize-b.poolSize||a.budget-b.budget||a.proposal.localeCompare(b.proposal));
const metaWeightSummary=[...metaWeightSums.entries()].map(([key,value])=>({key,meanWeight:value.sum/value.count,observations:value.count,evidenceScopes:value.scopes}));
const payload={generatedAt:new Date().toISOString(),source:csvPath,draws:rows.length,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,minTrain,sampledTargets:indices.length,poolSizes,budgets,positions:5,regimeCounts:Object.fromEntries(regimes),metaOutcomeRows:metaOutcomes.length,metaWeightSummary,pairedInferenceSummary,results,warnings:[
 "Walk-forward estricto: cada pronóstico utiliza únicamente sorteos anteriores al objetivo.",
 "La muestra usa objetivos cronológicos distribuidos uniformemente; no es una evaluación prospectiva congelada.",
 "La inferencia pareada agrega los cinco dígitos por concurso y compara cada variante con el consenso de pools; el p-valor es un control exploratorio y no corrige por múltiples comparaciones.",
 "La meta-mezcla ajusta pesos con resultados anteriores y mantiene exploración; sus decisiones también se evalúan cronológicamente.",
 "Las propuestas y pesos son experimentales; los intervalos Wilson no corrigen por comparaciones múltiples.",
 "El azar uniforme de referencia es budget/10; debe interpretarse junto con las dependencias y la variabilidad temporal."
]};
const md=[
 "# Motor adaptativo TRIS · evaluación walk-forward",
 "",
 `- Sorteos: ${rows.length} (${rows[0]?.drawId}–${rows.at(-1)?.drawId})`,
 `- Objetivos evaluados: ${indices.length}; posiciones: 5; tamaños internos de pool: ${poolSizes.join(", ")}`,
 `- Presupuestos candidatos: ${budgets.join(", ")}`,
 "",
 "| Pool size | Presupuesto | Propuesta | Aciertos | Evaluados | Tasa | Baseline aciertos/tasa | IDA | Diferencia pp | IC95% Wilson | Diferencia pareada media | p permutación | Referencia uniforme |",
 "|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|",
 ...results.map(r=>`| ${r.poolSize} | ${r.budget} | ${r.proposal} | ${r.hits} | ${r.tested} | ${(100*(r.hitRate??0)).toFixed(2)}% | ${r.baselineHits??"—"}/${r.baselineTested??"—"} (${r.baselineHitRate===null?"—":(100*r.baselineHitRate).toFixed(2)+"%"}) | ${r.ida===null?"—":r.ida.toFixed(1)} | ${r.idaDifferencePp===null?"—":r.idaDifferencePp.toFixed(2)} | ${r.ci95.low===null?"—":(100*r.ci95.low).toFixed(2)+"–"+(100*r.ci95.high!).toFixed(2)+"%"} | ${(100*(r.pairedVsPoolConsensus?.meanDifference??0)).toFixed(2)}% | ${r.pairedVsPoolConsensus?.signPermutationP.toFixed(4)??"—"} | ${(100*r.uniformReference).toFixed(1)}% |`),
 "",
 "## Regímenes observados",
 ...Object.entries(payload.regimeCounts).map(([k,v])=>`- ${k}: ${v}`),
 "",
 "## Pesos medios de la meta-mezcla",
 "| Pool size | Presupuesto | Variante | Peso medio | Observaciones | Alcances de evidencia |",
 "|---:|---:|---|---:|---:|---|",
 ...metaWeightSummary.map(row=>{const [pool,budget,kind]=row.key.split("|");return `| ${pool} | ${budget} | ${kind} | ${row.meanWeight.toFixed(3)} | ${row.observations} | ${Object.entries(row.evidenceScopes).map(([k,v])=>k+":"+v).join(", ")} |`;}),
 "",
 "## Advertencias",
 ...payload.warnings.map(x=>"- "+x)
].join("\n");
await mkdir(outDir,{recursive:true});
await writeFile(resolve(outDir,"latest.json"),JSON.stringify(payload,null,2)+"\n");
await writeFile(resolve(outDir,"latest.md"),md+"\n");
console.log(JSON.stringify({draws:rows.length,sampledTargets:indices.length,rows:results.length,outDir}));
