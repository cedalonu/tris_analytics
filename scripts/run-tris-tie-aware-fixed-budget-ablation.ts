#!/usr/bin/env tsx
/** Tie-aware Borda ablation: cutoff ties are fractional, never digit-order wins. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {runTieAwareFixedBudgetAblation,TIE_AUDIT_METHODS} from "../src/research/tie-aware-fixed-budget-ablation";
const file=process.argv[2];
if(!file){console.error("Uso: npm run research:tie-aware-fixed-budget-ablation -- ./data/Tris.csv");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imported=importTrisCsv(csv),draws=imported.validation.valid;
if(imported.validation.errors.length||imported.validation.warnings.some(w=>w.startsWith("draw gap "))){console.error("Análisis detenido: errores o huecos en el histórico.");process.exit(1);}
const minTrain=1000,remaining=draws.length-minTrain;
if(remaining<100){console.error("Histórico insuficiente.");process.exit(1);}
const d=draws.length,discoveryEnd=minTrain+Math.floor(remaining*.6),validationEnd=minTrain+Math.floor(remaining*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:d}];
const budgets=[3,5,7],windows=[50,100,200],rows:any[]=[];
for(let position=0;position<5;position++)rows.push(...runTieAwareFixedBudgetAblation(draws.map(x=>x.digits[position]),position,phases,budgets,windows));
const sha256=createHash("sha256").update(csv).digest("hex");
const output={method:"tris-tie-aware-fixed-budget-ablation-v1",generatedAt:new Date().toISOString(),inputFile:basename(file),sha256,
 validDraws:d,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],minimumTrainingDraws:minTrain,methods:TIE_AUDIT_METHODS,
 aggregation:"Borda rank sum; tied candidates at the K cutoff receive fractional inclusion probability (remaining slots / tie size). No digit-order tie-break is used for expected hit rates.",
 phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),
 budgets,windows,rows,limitations:[
 "The expected hit rate is a tie-aware inclusion estimate, not a realized deterministic ticket result.",
 "When all digits tie, expected inclusion equals K/10; the method has no discriminatory ranking information.",
 "The legacy deterministic ascending-digit tie-break is reported only as a diagnostic and is not used for the principal comparison.",
 "All comparisons are chronological and use only prior draws; no production pool or frozen forecast is changed.",
 "Digit inclusion is not prize probability, profitability, expected value or proof of future advantage."
 ]};
const dir=resolve("reports/tie-aware-fixed-budget-ablation");await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%",pp=(x:number)=>(100*x).toFixed(2)+" pp";
const keys=[...new Set(rows.map(r=>[r.subset.join(" + "),r.budget,r.window].join("|")))];
const summary=phases.flatMap(p=>keys.map(key=>{
 const [subset,budget,window]=key.split("|"),group=rows.filter(r=>r.phase===p.phase&&r.subset.join(" + ")===subset&&r.budget===Number(budget)&&r.window===Number(window));
 const avg=(k:string)=>group.reduce((s,r)=>s+r[k],0)/Math.max(1,group.length);
 return {phase:p.phase,subset,budget:Number(budget),window:Number(window),rate:avg("expectedHitRate"),baseline:avg("frequencyExpectedRate"),delta:avg("deltaVsFrequency"),ambiguous:avg("ambiguousRate"),legacy:avg("deterministicHitRate")};
}));
const lines=["# TRIS · ablación Borda con desempate estadístico",
"","- CSV: "+basename(file),"- SHA-256: "+sha256,"- Sorteos: "+d+" ("+draws[0].drawId+"–"+draws.at(-1)!.drawId+")",
"- Fases cronológicas: discovery 60%, validation 20%, holdout 20%; 1,000 sorteos iniciales.",
"- Presupuestos: "+budgets.join(", ")+"; ventanas: "+windows.join(", ")+"; posiciones R1–R5.",
"- El resultado principal distribuye fraccionalmente los empates que cruzan el corte K.",
"","## Resumen por fase / subconjunto / presupuesto / ventana",
"| Fase | Métodos | K | Ventana | Acierto esperado | Frec. móvil esperada | Δ vs frecuencia | Objetivos con empate | Desempate ascendente (solo diagnóstico) |",
"|---|---|---:|---:|---:|---:|---:|---:|---:|",
...summary.map(r=>"| "+r.phase+" | "+r.subset+" | "+r.budget+" | "+r.window+" | "+pct(r.rate)+" | "+pct(r.baseline)+" | "+pp(r.delta)+" | "+pct(r.ambiguous)+" | "+pct(r.legacy)+" |"),
"","## Limitaciones",...output.limitations.map(x=>"- "+x),
"","## Integridad",...(imported.validation.warnings.length?imported.validation.warnings.map(x=>"- "+x):["- Sin advertencias de importación."])].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),lines);console.log(lines);
