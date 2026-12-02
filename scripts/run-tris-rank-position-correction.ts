import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildV4Report} from "../src/HybridV4Panel";

const csvPath=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(csvPath,"utf8");
const parsed=importTrisCsv(raw);
if(parsed.validation.errors.length||parsed.validation.warnings.some(x=>x.startsWith("draw gap "))) {
  throw new Error("Canonical CSV inválido o con saltos de concursos.");
}
const draws=[...parsed.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const report=buildV4Report(draws as any,3,5,5000) as any;
if(!report?.backtest?.length) throw new Error("No se pudo reconstruir el backtest V4.");
const rows=report.backtest as Array<{drawId:number;actual:number[];rankings:number[][];candidates:number[][];hits:number}>;
const positions=5,rankCount=10;
for(const row of rows) for(let p=0;p<positions;p++) {
  if(!Array.isArray(row.rankings[p])||row.rankings[p].length!==rankCount||new Set(row.rankings[p]).size!==rankCount||!row.rankings[p].includes(row.actual[p])) {
    throw new Error("Ranking incompleto, con duplicados o sin el dígito real en concurso #"+row.drawId+", R"+(p+1));
  }
}
const sha256=createHash("sha256").update(raw).digest("hex");
const rankIndex=(row:any,p:number)=>row.rankings[p].indexOf(row.actual[p])+1;
const descriptive=Array.from({length:positions},(_,p)=>{
  const counts=Array(rankCount).fill(0);
  for(const row of rows){const r=rankIndex(row,p);if(r<1)throw new Error("El dígito real no aparece en el ranking completo.");counts[r-1]++;}
  return {position:"R"+(p+1),n:rows.length,rankCounts:counts.map((hits,i)=>({rank:i+1,hits,rate:100*hits/rows.length})),top5Hits:counts.slice(0,5).reduce((a,b)=>a+b,0),top5Rate:100*counts.slice(0,5).reduce((a,b)=>a+b,0)/rows.length};
});
const trainWindow=300,testBlock=40;
if(rows.length<trainWindow+testBlock*2)throw new Error("Se requieren al menos "+(trainWindow+testBlock*2)+" sorteos para calibración y dos bloques de prueba.");
const folds:any[]=[];
for(let start=trainWindow;start+testBlock<=rows.length;start+=testBlock){
  const train=rows.slice(start-trainWindow,start),test=rows.slice(start,start+testBlock);
  const selected:number[][]=[];
  const calibration:any[]=[];
  for(let p=0;p<positions;p++){
    const counts=Array(rankCount).fill(0);
    for(const row of train){const r=rankIndex(row,p);if(r<1)throw new Error("Ranking histórico incompleto.");counts[r-1]++;}
    const slots=Array.from({length:rankCount},(_,i)=>i+1).sort((a,b)=>counts[b-1]-counts[a-1]||a-b).slice(0,5);
    selected[p]=slots;
    calibration.push({position:"R"+(p+1),selectedRanks:slots,trainRankHits:counts.map((hits,i)=>({rank:i+1,hits,rate:100*hits/train.length}))});
  }
  const baselineByPosition=Array.from({length:positions},(_,p)=>test.filter(row=>rankIndex(row,p)<=5).length);
  const correctedByPosition=Array.from({length:positions},(_,p)=>test.filter(row=>selected[p].includes(rankIndex(row,p))).length);
  const baselineIntegral=test.filter(row=>Array.from({length:positions},(_,p)=>rankIndex(row,p)<=5).every(Boolean)).length;
  const correctedIntegral=test.filter(row=>Array.from({length:positions},(_,p)=>selected[p].includes(rankIndex(row,p))).every(Boolean)).length;
  folds.push({fold:folds.length+1,train:{n:train.length,firstDraw:train[0].drawId,lastDraw:train.at(-1).drawId},test:{n:test.length,firstDraw:test[0].drawId,lastDraw:test.at(-1).drawId},calibration,baseline:{integralHits:baselineIntegral,byPosition:baselineByPosition},corrected:{integralHits:correctedIntegral,byPosition:correctedByPosition}});
}
const tested=folds.reduce((s,f)=>s+f.test.n,0);
const baselineIntegral=folds.reduce((s,f)=>s+f.baseline.integralHits,0);
const correctedIntegral=folds.reduce((s,f)=>s+f.corrected.integralHits,0);
const byPosition=Array.from({length:positions},(_,p)=>{
  const baselineHits=folds.reduce((s,f)=>s+f.baseline.byPosition[p],0);
  const correctedHits=folds.reduce((s,f)=>s+f.corrected.byPosition[p],0);
  const selectedFrequency=Array(rankCount).fill(0);
  for(const f of folds)for(const r of f.calibration[p].selectedRanks)selectedFrequency[r-1]++;
  return {position:"R"+(p+1),baselineHits,correctedHits,baselineRate:100*baselineHits/tested,correctedRate:100*correctedHits/tested,deltaHits:correctedHits-baselineHits,selectedRankFrequency:selectedFrequency.map((foldsSelected,i)=>({rank:i+1,foldsSelected}))};
});
const result={
  experiment:"TRIS V4 rank-position efficacy and walk-forward rank-slot correction",
  source:csvPath,sha256,validDraws:draws.length,evaluationDraws:rows.length,firstDraw:rows[0].drawId,lastDraw:rows.at(-1).drawId,
  rankingLength:rankCount,candidateBudget:5,descriptive,
  correction:{trainWindow,testBlock,folds:folds.length,testedDraws:tested,baseline:{integralHits:baselineIntegral,integralRate:100*baselineIntegral/tested},corrected:{integralHits:correctedIntegral,integralRate:100*correctedIntegral/tested},byPosition,folds},
  method:"The full V4 ranking (10 digits per position) is reconstructed chronologically. Descriptive rank efficacy counts the historical rank occupied by the actual digit. For each walk-forward fold, each position independently selects the five rank slots with the highest hit counts in the immediately preceding 300 evaluated draws; ties retain the better original rank. Those five slots are frozen for the next 40 draws. No target or future draw contributes to its correction. V4 generators are unchanged.",
  safeguards:["V4 remains frozen; this is a separate post-ranking correction experiment.","The actual digit must be present exactly once in each ten-digit ranking.","Rank-slot selection is learned independently for R1–R5.","Calibration window is 300 prior evaluated draws; test block is 40 draws.","No tuning against the test blocks; five slots are always selected.","This measures historical rank ordering and prospective backtest coverage, not calibrated lottery probabilities."]
};
await mkdir("reports/rank-position-correction",{recursive:true});
await writeFile("reports/rank-position-correction/latest.json",JSON.stringify(result,null,2)+"\n");
const pct=(x:number)=>x.toFixed(2)+"%";
const lines=[
"# TRIS · eficacia de puestos del ranking y corrector posterior a V4","",
"- Concursos válidos: "+draws.length,
"- Backtest descriptivo V4: #"+result.firstDraw+"–#"+result.lastDraw+" ("+rows.length+" sorteos)",
"- SHA-256 del CSV: "+sha256,
"- Cada ranking tiene 10 puestos; presupuesto final: 5 candidatos por posición.","",
"## Eficacia histórica por puesto",
"Cada tasa es el porcentaje de sorteos evaluados en que el dígito ganador ocupó ese puesto exacto. Cada puesto tuvo el mismo número de oportunidades.",
"",
...descriptive.flatMap((x:any)=>["### "+x.position,"","| Puesto | Aciertos | Tasa sobre sorteos |","|---:|---:|---:|",...x.rankCounts.map((r:any)=>"| "+r.rank+" | "+r.hits+"/"+x.n+" | "+pct(r.rate)+" |"),"", "**Top 5 original:** "+x.top5Hits+"/"+x.n+" ("+pct(x.top5Rate)+").",""]),
"## Prueba walk-forward del corrector",
"- Calibración: "+trainWindow+" sorteos anteriores por posición.",
"- Aplicación: bloques congelados de "+testBlock+" sorteos.",
"- Bloques: "+folds.length+"; sorteos de prueba: "+tested+".",
"",
"| Modelo | Aciertos integrales | Tasa integral |","|---|---:|---:|",
"| V4 original | "+baselineIntegral+"/"+tested+" | "+pct(100*baselineIntegral/tested)+" |",
"| V4 + corrector de puestos | "+correctedIntegral+"/"+tested+" | "+pct(100*correctedIntegral/tested)+" |","",
"## Resultado por posición",
"| Posición | V4 Top 5 | Corregido | Diferencia |","|---|---:|---:|",
...byPosition.map(x=>"| "+x.position+" | "+x.baselineHits+"/"+tested+" ("+pct(x.baselineRate)+") | "+x.correctedHits+"/"+tested+" ("+pct(x.correctedRate)+") | "+(x.deltaHits>0?"+":"")+x.deltaHits+" |"),
"",
"## Frecuencia con que se seleccionó cada puesto",
...byPosition.flatMap(x=>["### "+x.position,"",x.selectedRankFrequency.map(r=>"Puesto "+r.rank+": "+r.foldsSelected+"/"+folds.length+" bloques").join(" · "),""]),
"## Selección por bloque",
"| Bloque | Prueba | R1 | R2 | R3 | R4 | R5 | Integral V4 | Integral corregido |",
"|---:|---|---|---|---|---|---:|---:|",
...folds.map(f=>"| "+f.fold+" | #"+f.test.firstDraw+"–#"+f.test.lastDraw+" | "+f.calibration.map((x:any)=>x.selectedRanks.join(",")).join(" | ")+" | "+f.baseline.integralHits+"/"+f.test.n+" | "+f.corrected.integralHits+"/"+f.test.n+" |"),
"",
"## Salvaguardas",...result.safeguards.map(x=>"- "+x)
].join("\n");
await writeFile("reports/rank-position-correction/latest.md",lines+"\n");
console.log(lines);
