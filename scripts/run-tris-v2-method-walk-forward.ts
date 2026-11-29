#!/usr/bin/env tsx
/** Dedicated chronological walk-forward for deterministic Pools 1–7.
 * Pools 4–7 are the canonical v2 signals; all methods share targets, history,
 * pool sizes and windows. Descriptive research only; no ledger writes.
 */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {runPoolMethodExperiment} from "../src/research/pool-method-experiment";
import type {Pos,ResearchPoolMethod} from "../src/research-core";

const file=process.argv[2];
if(!file){console.error("Uso: npm run research:v2-method-walk-forward -- ./data/Tris.csv");process.exit(2);}
const inputPath=resolve(file),csv=await readFile(inputPath,"utf8");
const imported=importTrisCsv(csv),draws=imported.validation.valid;
if(imported.validation.errors.length){console.error(imported.validation.errors.join("\n"));process.exit(1);}
if(imported.validation.warnings.some(w=>w.startsWith("draw gap "))){console.error("Análisis detenido: el CSV tiene huecos en los IDs de sorteo.");process.exit(1);}
const minTrain=1000;
if(draws.length<=minTrain+30){console.error("Se requieren más de 1,030 sorteos válidos.");process.exit(1);}
const methods:ResearchPoolMethod[]=["frequency","long-absence","short-absence","balanced","recent-frequency","balanced-80-20","balanced-70-30"];
const labels:Record<ResearchPoolMethod,string>={
 frequency:"Pool 1 · Frecuencia global",
 "long-absence":"Pool 2 · Ausencia larga",
 "short-absence":"Pool 3 · Ausencia corta",
 balanced:"Pool 4 · Estabilidad estructural",
 "recent-frequency":"Pool 5 · Impulso reciente",
 "balanced-80-20":"Pool 6 · Vencimiento de ciclo",
 "balanced-70-30":"Pool 7 · Regularidad de ciclo"
};
const positions:Pos[]=[0,1,2,3,4],sizes=[3,5,6,7],windows=[50,100,200];
const remaining=draws.length-minTrain;
const discoveryEnd=minTrain+Math.floor(remaining*.6);
const validationEnd=minTrain+Math.floor(remaining*.8);
const phases=[
 {phase:"discovery",start:minTrain,end:discoveryEnd},
 {phase:"validation",start:discoveryEnd,end:validationEnd},
 {phase:"holdout",start:validationEnd,end:draws.length}
];
const rows:any[]=[];
for(const p of positions)for(const window of windows)for(const phase of phases){
 const phaseDraws=draws.slice(0,phase.end);
 const result=runPoolMethodExperiment(phaseDraws,p,methods,sizes,phase.start,window);
 for(const row of result){
  rows.push({...row,phase:phase.phase,firstDrawId:draws[phase.start].drawId,lastDrawId:draws[phase.end-1].drawId,
   label:labels[row.method],algorithmVersion:row.method==="balanced"||row.method==="recent-frequency"||row.method==="balanced-80-20"||row.method==="balanced-70-30"?"v2":"baseline"});
 }
}
for(const group of new Set(rows.map(r=>[r.position,r.window,r.poolSize,r.phase].join("|")))){
 const same=rows.filter(r=>[r.position,r.window,r.poolSize,r.phase].join("|")===group);
 if(new Set(same.map(r=>r.tested)).size!==1)throw new Error("Comparación no pareada: distinto número de sorteos en "+group);
}
const baselineKey=(r:any)=>[r.position,r.window,r.poolSize,r.phase].join("|");
const enriched=rows.map(r=>{
 const baseline=rows.find(x=>x.method==="frequency"&&baselineKey(x)===baselineKey(r));
 return {...r,differenceVsPool1:baseline?r.hitRate-baseline.hitRate:null,
  differenceVsRollingFrequency:r.hitRate-r.rollingFrequencyRate};
});
const summaries=methods.flatMap(method=>phases.flatMap(phase=>sizes.flatMap(poolSize=>windows.map(window=>{
 const group=enriched.filter(r=>r.method===method&&r.phase===phase.phase&&r.poolSize===poolSize&&r.window===window);
 const mean=(key:string)=>group.length?group.reduce((sum,r)=>sum+(r[key]??0),0)/group.length:null;
 return {method,label:labels[method],phase:phase.phase,poolSize,window,positions:group.length,
  meanHitRate:mean("hitRate"),meanPool1Rate:mean("differenceVsPool1"),meanRollingFrequencyRate:mean("differenceVsRollingFrequency"),
  totalHits:group.reduce((sum,r)=>sum+r.hits,0),totalTested:group.reduce((sum,r)=>sum+r.tested,0)};
}))));
const sha256=createHash("sha256").update(csv).digest("hex");
const output={generatedAt:new Date().toISOString(),inputFile:basename(inputPath),sha256,
 provenance:imported.provenance,validDraws:draws.length,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],
 algorithmVersion:"tris-positional-methods-v2",minimumTrainingDraws:minTrain,\n splitPolicy:"Each phase evaluates only draws after its training prefix; every target ranking uses preceding draws only.",
 phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),
 positions,sizes,windows,methods:methods.map(method=>({method,label:labels[method],algorithmVersion:labels[method].startsWith("Pool 4")||labels[method].startsWith("Pool 5")||labels[method].startsWith("Pool 6")||labels[method].startsWith("Pool 7")?"v2":"baseline"})),
 rows:enriched,summaries};
const dir=resolve("reports/v2-method-walk-forward");await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n","utf8");
const pct=(v:number|null)=>v===null?"n/a":(100*v).toFixed(2)+"%";
const pp=(v:number|null)=>v===null?"n/a":(100*v).toFixed(2)+" pp";
const lines=[
 "# TRIS · walk-forward dedicado de Pools 1–7",
 "",
 "## Integridad y diseño",
 "- Fuente: "+basename(inputPath),
 "- SHA-256: "+sha256,
 "- Sorteos válidos: "+draws.length+" ("+draws[0].drawId+"–"+draws.at(-1)!.drawId+")",
 "- Algoritmo: tris-positional-methods-v2 para Pools 4–7; Pools 1–3 son referencias deterministas.",
 "- Entrenamiento inicial: "+minTrain+" sorteos. Fases cronológicas sin solapamiento: discovery 60%, validation 20%, holdout 20% del tramo restante.",
 "- Todos los métodos comparten exactamente los mismos sorteos objetivo, posición, tamaño y ventana dentro de cada comparación.",
 "- Tamaños: "+sizes.join(", ")+". Ventanas: "+windows.join(", ")+". Posiciones: R1–R5.",
 "",
  "## Resumen medio de R1–R5",
  "| Pool | Fase | Tamaño | Ventana | Acierto medio | Δ vs Pool 1 | Δ vs frec. móvil |",
  "|---|---|---:|---:|---:|---:|---:|",
  ...summaries.map(r=>"| "+r.label+" | "+r.phase+" | "+r.poolSize+" | "+r.window+" | "+pct(r.meanHitRate)+" | "+pp(r.meanPool1Rate)+" | "+pp(r.meanRollingFrequencyRate)+" |"),
  "",
 "| Pool | Fase | Pos. | Tamaño | Ventana | Sorteos | Acierto | Pool 1 freq. | Δ vs Pool 1 | Frec. móvil | Δ vs frec. móvil |",
 "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
 ...enriched.map(r=>"| "+r.label+" | "+r.phase+" | R"+(r.position+1)+" | "+r.poolSize+" | "+r.window+" | "+r.tested+" | "+pct(r.hitRate)+" | "+pct(rows.find(x=>x.method==="frequency"&&baselineKey(x)===baselineKey(r))?.hitRate??null)+" | "+pp(r.differenceVsPool1)+" | "+pct(r.rollingFrequencyRate)+" | "+pp(r.differenceVsRollingFrequency)+" |"),
 "",
 "## Lectura correcta",
 "- Δ compara cada método con Pool 1 y con frecuencia móvil en los mismos sorteos; no compara muestras distintas.",
 "- Las diferencias son descriptivas. No se calculan p-valores ni intervalos ingenuos que supongan independencia de sorteos.",
 "- La fase discovery sirve para exploración; validation y holdout permanecen separados y no deben usarse para reajustar retrospectivamente las fórmulas.",
 "- Pool 4–7 son señales distintas por diseño; la diversidad o el solapamiento no prueban mayor capacidad predictiva.",
 "- No mide premios, rentabilidad ni EV; no modifica pools prospectivos, candidatos ni ledger.",
 "",
 "## Calidad de datos",
 ...(imported.validation.warnings.length?imported.validation.warnings.map(w=>"- "+w):["- Sin advertencias de importación."])
].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),lines,"utf8");
console.log(lines);
