import {readFile,mkdir,appendFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildV4Report} from "../src/HybridV4Panel";
import {buildMotorReport} from "../src/MotorsStrategyPanel";

const csvPath=process.argv[2]??"data/canonical/Tris.csv";
const ledgerDir=process.argv[3]??"data/r1-rank-correction-prospective";
const raw=await readFile(csvPath,"utf8");
const parsed=importTrisCsv(raw);
if(parsed.validation.errors.length||parsed.validation.warnings.some(x=>x.startsWith("draw gap "))) throw new Error("Canonical CSV inválido o con saltos de concursos.");
const draws=[...parsed.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const sha256=createHash("sha256").update(raw).digest("hex");
const v4=buildV4Report(draws as any,3,5,5000) as any;
const motors=buildMotorReport(draws as any,5000,10) as any;
if(!v4?.backtest?.length||!motors?.forecast?.[0]?.digits?.length) throw new Error("No se pudo reconstruir el ranking V4 de R1.");
const trainWindow=300,priorStrength=20,position=0;
const history=v4.backtest as Array<{drawId:number;actual:number[];rankings:number[][]}>;
if(history.length<trainWindow) throw new Error("No hay 300 sorteos evaluados para calibrar R1.");
const train=history.slice(-trainWindow);
const opportunities=Array.from({length:10},()=>Array(10).fill(0));
const hits=Array.from({length:10},()=>Array(10).fill(0));
const digitHits=Array(10).fill(0);
for(const row of train){
 const ranking=row.rankings[position];
 if(!Array.isArray(ranking)||ranking.length!==10||new Set(ranking).size!==10) throw new Error("Ranking R1 inválido en #"+row.drawId);
 for(let d=0;d<10;d++){
  const rank=ranking.indexOf(d);
  if(rank<0) throw new Error("Dígito ausente del ranking R1.");
  opportunities[d][rank]++;
  if(row.actual[position]===d){hits[d][rank]++;digitHits[d]++;}
 }
}
const baseRates=digitHits.map(x=>x/train.length);
const currentRanking=motors.forecast[0].digits as number[];
if(currentRanking.length!==10||new Set(currentRanking).size!==10) throw new Error("El pronóstico preliminar R1 no contiene los diez dígitos únicos.");
const corrected=currentRanking.map((digit,rank)=>{
 const exposure=opportunities[digit][rank];
 const score=(hits[digit][rank]+priorStrength*baseRates[digit])/(exposure+priorStrength);
 return {digit,originalRank:rank+1,score,opportunities:exposure,cellHits:hits[digit][rank]};
}).sort((a,b)=>b.score-a.score||a.originalRank-b.originalRank||a.digit-b.digit);
await mkdir(ledgerDir,{recursive:true});
const ledgerPath=ledgerDir+"/ledger.jsonl";
let events:any[]=[];
try{events=(await readFile(ledgerPath,"utf8")).split("\n").filter(Boolean).map(line=>JSON.parse(line));}catch{}
const forecastEvents=events.filter(x=>x.type==="forecast"&&x.schemaVersion===2);
const resolvedTargets=new Set(events.filter(x=>x.type==="resolution"&&x.schemaVersion===2).map(x=>x.targetDrawId));
const actualById=new Map(draws.map((d:any)=>[d.drawId,d]));
const newEvents:any[]=[];
for(const forecast of forecastEvents){
 if(resolvedTargets.has(forecast.targetDrawId)) continue;
 const actual:any=actualById.get(forecast.targetDrawId);
 if(!actual) continue;
 const actualDigit=actual.digits[0];
 newEvents.push({type:"resolution",schemaVersion:2,targetDrawId:forecast.targetDrawId,actualDigit,baselineHit:forecast.baselineTop5.includes(actualDigit),correctedHit:forecast.correctedTop5.includes(actualDigit),forecastSourceCutoff:forecast.sourceCutoff,resolvedAtSourceCutoff:draws.at(-1)!.drawId});
 resolvedTargets.add(forecast.targetDrawId);
}
const nextDraw=draws.at(-1)!.drawId+1;
if(!forecastEvents.some(x=>x.targetDrawId===nextDraw)){
 newEvents.push({type:"forecast",schemaVersion:2,targetDrawId:nextDraw,generatedAt:new Date().toISOString(),sourceCutoff:draws.at(-1)!.drawId,sourceSha256:sha256,trainWindow,priorStrength,calibrationFirstDraw:train[0].drawId,calibrationLastDraw:train.at(-1)!.drawId,baselineRanking:currentRanking,baselineTop5:currentRanking.slice(0,5),correctedRanking:corrected.map(x=>x.digit),correctedTop5:corrected.slice(0,5).map(x=>x.digit),correctedScores:corrected});
}
if(newEvents.length) await appendFile(ledgerPath,newEvents.map(x=>JSON.stringify(x)).join("\n")+"\n");
events=[...events,...newEvents];
const allForecasts=events.filter(x=>x.type==="forecast"&&x.schemaVersion===2);
const allResolutions=events.filter(x=>x.type==="resolution"&&x.schemaVersion===2);
const byResult=allResolutions.reduce((a,x)=>{a.baseline+=Number(x.baselineHit);a.corrected+=Number(x.correctedHit);return a;},{baseline:0,corrected:0});
const summary={experiment:"R1 V4 rank correction prospective holdout",generatedAt:new Date().toISOString(),sourceCutoff:draws.at(-1)!.drawId,sourceSha256:sha256,trainWindow,priorStrength,forecastCount:allForecasts.length,resolvedCount:allResolutions.length,pendingCount:allForecasts.length-allResolutions.length,baselineHits:byResult.baseline,correctedHits:byResult.corrected,deltaHits:byResult.corrected-byResult.baseline,latestForecast:allForecasts.at(-1)??null,latestResolution:allResolutions.at(-1)??null,integrity:"append-only forecast and resolution events; no forecast is rewritten after its target draw"};
await mkdir("reports/r1-rank-correction-prospective",{recursive:true});
await writeFile("reports/r1-rank-correction-prospective/latest.json",JSON.stringify(summary,null,2)+"\n");
const pct=(x:number,n:number)=>n?(100*x/n).toFixed(2)+"%":"—";
const md=[
"# R1 · corrector de ranking en prueba prospectiva","",
"- Corte oficial: #"+summary.sourceCutoff,
"- SHA-256: "+sha256,
"- Calibración fija: "+trainWindow+" sorteos previos.",
"- Suavizado fijo: "+priorStrength+".",
"- Pronósticos congelados: "+summary.forecastCount,
"- Resultados resueltos: "+summary.resolvedCount,
"- Pendientes: "+summary.pendingCount,"",
"| Modelo | Aciertos R1 | Tasa |",
"|---|---:|---:|",
"| V4 original | "+byResult.baseline+"/"+allResolutions.length+" | "+pct(byResult.baseline,allResolutions.length)+" |",
"| V4 + corrector R1 | "+byResult.corrected+"/"+allResolutions.length+" | "+pct(byResult.corrected,allResolutions.length)+" |",
"",
"**Diferencia:** "+(byResult.corrected-byResult.baseline>=0?"+":"")+(byResult.corrected-byResult.baseline)+" aciertos.",
"",
"## Pronóstico más reciente",
...(summary.latestForecast?[
"- Objetivo: #"+summary.latestForecast.targetDrawId,
"- Ranking V4: "+summary.latestForecast.baselineRanking.join(" · "),
"- Top 5 V4: "+summary.latestForecast.baselineTop5.join(" · "),
"- Ranking corregido: "+summary.latestForecast.correctedRanking.join(" · "),
"- Top 5 corregido: "+summary.latestForecast.correctedTop5.join(" · "),
"- Entrenamiento: #"+summary.latestForecast.calibrationFirstDraw+"–#"+summary.latestForecast.calibrationLastDraw
]:["Todavía no hay pronóstico congelado."]),
"",
"Las predicciones se guardan como eventos append-only antes del resultado. La resolución posterior compara exactamente el Top 5 V4 y el Top 5 corregido; no se recalcula una predicción ya congelada."
].join("\n")+"\n";
console.log(md);
