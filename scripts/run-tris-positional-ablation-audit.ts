#!/usr/bin/env tsx
/** Focused positional robustness audit for Pool 2 + Pool 3. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {runFixedBudgetAblation,ABLATION_METHODS} from "../src/research/fixed-budget-ablation";

const file=process.argv[2];
if(!file){console.error("Uso: npm run research:positional-ablation-audit -- ./data/Tris.csv");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imported=importTrisCsv(csv),draws=imported.validation.valid;
if(imported.validation.errors.length||imported.validation.warnings.some(w=>w.startsWith("draw gap "))){
 console.error("Análisis detenido: errores o huecos en el histórico.");process.exit(1);
}
const minTrain=1000,remaining=draws.length-minTrain;
if(remaining<100){console.error("Histórico insuficiente.");process.exit(1);}
const d=draws.length,discoveryEnd=minTrain+Math.floor(remaining*.6),validationEnd=minTrain+Math.floor(remaining*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:d}];
const budgets=[3,5,7],windows=[25,50,75,100,150,200,300,500],all:any[]=[];
for(let position=0;position<5;position++){
 const digits=draws.map(x=>x.digits[position]);
 all.push(...runFixedBudgetAblation(digits,position,phases,budgets,windows));
}
const target=["long-absence","short-absence"].join("|");
const rows=all.filter(r=>r.subset.join("|")===target || r.subset.length===1 && (r.subset[0]==="long-absence"||r.subset[0]==="short-absence"));
const configs=new Map<string,any>();
for(const r of rows){
 const key=[r.position,r.subset.join("+"),r.budget,r.window].join("|");
 const x=configs.get(key)||{position:r.position,subset:r.subset,budget:r.budget,window:r.window,phases:{}};
 x.phases[r.phase]={hitRate:r.hitRate,frequencyRate:r.frequencyRate,deltaVsFrequency:r.deltaVsFrequency,tested:r.tested,hits:r.hits};
 configs.set(key,x);
}
const summaries=[...configs.values()].map(x=>({...x,
 validationHoldoutSameSign:Math.sign(x.phases.validation?.deltaVsFrequency??0)===Math.sign(x.phases.holdout?.deltaVsFrequency??0)&&Math.sign(x.phases.validation?.deltaVsFrequency??0)!==0,
 bothPositive:(x.phases.validation?.deltaVsFrequency??0)>0&&(x.phases.holdout?.deltaVsFrequency??0)>0
}));
const sha256=createHash("sha256").update(csv).digest("hex");
const output={method:"tris-positional-pool2-pool3-robustness-v1",generatedAt:new Date().toISOString(),inputFile:basename(file),sha256,
 validDraws:d,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],minimumTrainingDraws:minTrain,
 phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),
 budgets,windows,methods:ABLATION_METHODS,aggregation:"Same Borda rank aggregation and fixed-budget frequency comparator as the primary ablation.",
 configurations:summaries,
 signPersistence:{total:summaries.length,bothPositive:summaries.filter(x=>x.bothPositive).length,sameNonzeroSign:summaries.filter(x=>x.validationHoldoutSameSign).length,validationPositive:summaries.filter(x=>(x.phases.validation?.deltaVsFrequency??0)>0).length,holdoutPositive:summaries.filter(x=>(x.phases.holdout?.deltaVsFrequency??0)>0).length},
 limitations:[
 "Focused audit expands the rolling windows to 25, 50, 75, 100, 150, 200, 300 and 500 draws.",
 "All five positions, budgets 3/5/7 and the same chronological discovery/validation/holdout boundaries are evaluated.",
 "Pool 2 + Pool 3 is compared with each component separately and the same rolling-frequency baseline.",
 "No window or position is selected using holdout; results are descriptive and the holdout remains a one-time audit.",
 "No formulas, production pools, frozen forecasts or prospective ledgers are modified.",
 "Digit inclusion hit rate is not prize rate, profitability, expected value or proof of future advantage."
 ]};
const dir=resolve("reports/positional-ablation-audit");await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%",pp=(x:number)=>(100*x).toFixed(2)+" pp";
const lines=["# TRIS · auditoría posicional de Pool 2 + Pool 3","","## Diseño",
"- CSV: "+basename(file),"- SHA-256: "+sha256,"- Sorteos válidos: "+d+" ("+draws[0].drawId+"–"+draws.at(-1)!.drawId+")",
"- Ventanas: "+windows.join(", "),"- Presupuestos: "+budgets.join(", "),"- Posiciones: R1–R5",
"- Comparadores: Pool 2, Pool 3, Pool 2 + Pool 3; frecuencia móvil.",
"- Fases cronológicas: discovery 60%, validation 20%, holdout 20% después de 1,000 sorteos de entrenamiento.",
"","## Persistencia de signo",
"- Configuraciones (posición × subconjunto × presupuesto × ventana): "+output.signPersistence.total,
"- Positivas en validation y holdout: "+output.signPersistence.bothPositive,
"- Mismo signo no nulo en ambas fases: "+output.signPersistence.sameNonzeroSign,
"- Positivas en validation: "+output.signPersistence.validationPositive,
"- Positivas en holdout: "+output.signPersistence.holdoutPositive,
"","## Detalle por configuración",
"| Pos. | Métodos | K | Ventana | Δ validación | Δ holdout | Mismo signo |",
"|---|---|---:|---:|---:|---:|---|",
...summaries.map(x=>"| R"+(x.position+1)+" | "+x.subset.join(" + ")+" | "+x.budget+" | "+x.window+" | "+pp(x.phases.validation?.deltaVsFrequency??0)+" | "+pp(x.phases.holdout?.deltaVsFrequency??0)+" | "+(x.validationHoldoutSameSign?"sí":"no")+" |"),
"","## Limitaciones",...output.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),lines);
console.log(lines);
