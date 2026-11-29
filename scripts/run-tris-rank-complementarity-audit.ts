#!/usr/bin/env tsx
/** Past-only rank complementarity audit for Pools 2, 3 and 6. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {runRankComplementarityAudit} from "../src/research/rank-complementarity-audit";

const file=process.argv[2];
if(!file){console.error("Uso: npm run research:rank-complementarity-audit -- ./data/Tris.csv");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imported=importTrisCsv(csv),draws=imported.validation.valid;
if(imported.validation.errors.length||imported.validation.warnings.some(w=>w.startsWith("draw gap "))){
 console.error("Análisis detenido: errores o huecos en el histórico.");process.exit(1);
}
const minTrain=1000,remaining=draws.length-minTrain;
if(remaining<100){console.error("Histórico insuficiente.");process.exit(1);}
const d=draws.length,discoveryEnd=minTrain+Math.floor(remaining*.6),validationEnd=minTrain+Math.floor(remaining*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:d}];
const budgets=[3,5,7],windows=[25,50,75,100,150,200,300,500],rows:any[]=[];
for(let position=0;position<5;position++){
 const digits=draws.map(x=>x.digits[position]);
 rows.push(...runRankComplementarityAudit(digits,position,phases,budgets,windows));
}
const sha256=createHash("sha256").update(csv).digest("hex");
const byPhase=(phase:string)=>rows.filter(r=>r.phase===phase);
const aggregate=(phase:string)=>{
 const rs=byPhase(phase),n=rs.reduce((s,r)=>s+r.tested,0)||1;
 const fields=["p2p3Hits","pool6Hits","combinedHits","combinedEqualsPool6","combinedEqualsP2P3","pool6ChangedP2P3","pool6AddedDigits","pool6RemovedDigits","meanCorrP2P3","meanCorrP2P6","meanCorrP3P6","meanP2ContributionSelected","meanP3ContributionSelected","meanP6ContributionSelected"];
 const out:any={phase,configurations:rs.length};
 for(const f of fields)out[f]=rs.reduce((s,r)=>s+r[f]*(f.startsWith("mean")?r.tested:1),0)/(f.startsWith("mean")?n:rs.length||1);
 return out;
};
const output={method:"tris-rank-complementarity-audit-v1",generatedAt:new Date().toISOString(),inputFile:basename(file),sha256,
 validDraws:d,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],minimumTrainingDraws:minTrain,
 phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),
 budgets,windows,methods:["long-absence","short-absence","balanced-80-20"],
 aggregation:"Borda rank sum; each method contributes 10-rank per digit. All rankings use only prior draws.",
 summaries:phases.map(p=>aggregate(p.phase)),rows,
 limitations:[
 "Rank correlations and Borda contributions are descriptive diagnostics, not significance tests.",
 "Selection-set equality and replacement counts are measured per target draw; no holdout configuration is selected or tuned.",
 "Same chronological split and canonical CSV snapshot as the preceding ablation audits.",
 "Digit inclusion hit rate is not prize rate, profitability, expected value or proof of future advantage.",
 "No formulas, production pools, frozen forecasts or prospective ledgers are modified."
 ]};
const dir=resolve("reports/rank-complementarity-audit");await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const pp=(hits:number,tested:number,budget:number)=>(100*hits/tested).toFixed(2)+"%";
const lines=["# TRIS · auditoría de complementariedad de rankings",
"","## Diseño","- CSV: "+basename(file),"- SHA-256: "+sha256,
"- Sorteos válidos: "+d+" ("+draws[0].drawId+"–"+draws.at(-1)!.drawId+")",
"- Ventanas: "+windows.join(", "),"- Presupuestos: "+budgets.join(", "),"- Posiciones: R1–R5",
"- Fases: discovery 60%, validation 20%, holdout 20%; 1,000 sorteos iniciales de entrenamiento.",
"- Pool 2: long-absence; Pool 3: short-absence; Pool 6: balanced-80-20.",
"","## Resumen por fase",
"| Fase | Configs | Corr. P2-P3 | Corr. P2-P6 | Corr. P3-P6 | Igual a P6 | Cambia P2+P3 al añadir P6 |",
"|---|---:|---:|---:|---:|---:|---:|",
...output.summaries.map((s:any)=>"| "+s.phase+" | "+s.configurations+" | "+s.meanCorrP2P3.toFixed(3)+" | "+s.meanCorrP2P6.toFixed(3)+" | "+s.meanCorrP3P6.toFixed(3)+" | "+pct(s.combinedEqualsPool6/s.configurations)+" | "+pct(s.pool6ChangedP2P3/s.configurations)+" |"),
"","## Resultados por posición / presupuesto / ventana / fase",
"| Fase | Pos. | K | Ventana | Hit P2+P3 | Hit P6 | Hit P2+P3+P6 | Igual a P6 | Cambia selección | Corr. P2-P3 | Corr. P2-P6 | Corr. P3-P6 |",
"|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
...rows.map(r=>"| "+r.phase+" | R"+(r.position+1)+" | "+r.budget+" | "+r.window+" | "+pct(r.p2p3Hits/r.tested)+" | "+pct(r.pool6Hits/r.tested)+" | "+pct(r.combinedHits/r.tested)+" | "+pct(r.combinedEqualsPool6/r.tested)+" | "+pct(r.pool6ChangedP2P3/r.tested)+" | "+r.meanCorrP2P3.toFixed(3)+" | "+r.meanCorrP2P6.toFixed(3)+" | "+r.meanCorrP3P6.toFixed(3)+" |"),
"","## Limitaciones",...output.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),lines);console.log(lines);
