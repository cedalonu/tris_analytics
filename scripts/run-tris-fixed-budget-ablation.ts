#!/usr/bin/env tsx
/** Fixed-budget ablation of Pools 2, 3 and 6; no production state is changed. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {runFixedBudgetAblation,ABLATION_METHODS} from "../src/research/fixed-budget-ablation";
const file=process.argv[2];
if(!file){console.error("Uso: npm run research:fixed-budget-ablation -- ./data/Tris.csv");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imported=importTrisCsv(csv),draws=imported.validation.valid;
if(imported.validation.errors.length||imported.validation.warnings.some(w=>w.startsWith("draw gap "))){
 console.error("Análisis detenido: errores o huecos en el histórico.");process.exit(1);
}
const minTrain=1000,remaining=draws.length-minTrain;
if(remaining<100){console.error("Histórico insuficiente.");process.exit(1);}
const d=draws.length,discoveryEnd=minTrain+Math.floor(remaining*.6),validationEnd=minTrain+Math.floor(remaining*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:d}];
const budgets=[3,5,7],windows=[50,100,200],rows:any[]=[];
for(let position=0;position<5;position++){
 const digits=draws.map(x=>x.digits[position]);
 rows.push(...runFixedBudgetAblation(digits,position,phases,budgets,windows));
}
const sha256=createHash("sha256").update(csv).digest("hex");
const output={method:"tris-fixed-budget-rank-ablation-v1",generatedAt:new Date().toISOString(),inputFile:basename(file),sha256,
 validDraws:d,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],minimumTrainingDraws:minTrain,
 methods:ABLATION_METHODS,aggregation:"Borda rank sum; score per digit = sum(10-rank); deterministic tie-break ascending digit.",
 phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),
 budgets,windows,rows,limitations:[
 "Todas las variantes usan exactamente el mismo presupuesto de dígitos, posición, ventana y sorteos objetivo.",
 "La evaluación de cada sorteo utiliza exclusivamente sorteos anteriores; frecuencia móvil usa la misma ventana previa.",
 "Borda agrega rankings completos, no la unión de pools; no se cambian las fórmulas originales ni los pools de producción.",
 "Discovery es exploración; validation y holdout son fases cronológicas separadas. No seleccionar parámetros mirando holdout.",
 "Resultados descriptivos de acierto de inclusión; no son premios, rentabilidad, EV ni evidencia de ventaja futura."
 ]};
const dir=resolve("reports/fixed-budget-ablation");await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%",pp=(x:number)=>(100*x).toFixed(2)+" pp";
const lines=["# TRIS · ablación de métodos con presupuesto fijo","","## Diseño",
"- CSV: "+basename(file),"- SHA-256: "+sha256,"- Sorteos: "+d+" ("+draws[0].drawId+"–"+draws.at(-1)!.drawId+")",
"- Métodos: Pool 2 (ausencia larga), Pool 3 (ausencia corta), Pool 6 (vencimiento de ciclo).",
"- Agregación Borda sobre ranking completo; mismo presupuesto K para cada subconjunto.",
"- Ventanas: "+windows.join(", ")+"; presupuestos: "+budgets.join(", ")+"; posiciones R1–R5.",
"- Cada fase evalúa solo objetivos posteriores a su inicio y cada objetivo usa únicamente su prefijo histórico.",
"","## Resultados por posición",
"| Fase | Pos. | Métodos | K | Ventana | N | Acierto | Frec. móvil | Δ vs frec. móvil |",
"|---|---:|---|---:|---:|---:|---:|---:|---:|",
...rows.map(r=>"| "+r.phase+" | R"+(r.position+1)+" | "+r.subset.join(" + ")+" | "+r.budget+" | "+r.window+" | "+r.tested+" | "+pct(r.hitRate)+" | "+pct(r.frequencyRate)+" | "+pp(r.deltaVsFrequency)+" |"),
"","## Resumen por fase y configuración",
"| Fase | Métodos | K | Ventana | Acierto medio R1–R5 | Δ medio vs frecuencia |",
"|---|---|---:|---:|---:|---:|",
...phases.flatMap(p=>ABLATION_METHODS.length?rows.filter(r=>r.phase===p.phase).reduce((acc,r)=>{
 const key=[r.subset.join("+"),r.budget,r.window].join("|");let x=acc.find(z=>z.key===key);
 if(!x){x={key,subset:r.subset.join(" + "),budget:r.budget,window:r.window,rates:[],deltas:[]};acc.push(x);}
 x.rates.push(r.hitRate);x.deltas.push(r.deltaVsFrequency);return acc;
 },[] as any[]).map(x=>"| "+p.phase+" | "+x.subset+" | "+x.budget+" | "+x.window+" | "+pct(x.rates.reduce((a:number,b:number)=>a+b,0)/x.rates.length)+" | "+pp(x.deltas.reduce((a:number,b:number)=>a+b,0)/x.deltas.length)) : []),
"","## Limitaciones",...output.limitations.map(x=>"- "+x),"","## Integridad",...(imported.validation.warnings.length?imported.validation.warnings.map(x=>"- "+x):["- Sin advertencias de importación."])].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),lines);
console.log(lines);
