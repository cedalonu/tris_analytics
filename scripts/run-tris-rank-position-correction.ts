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
const positions=5,digitCount=10,rankCount=10;
for(const row of rows) for(let p=0;p<positions;p++) {
  if(!Array.isArray(row.rankings[p])||row.rankings[p].length!==rankCount||new Set(row.rankings[p]).size!==rankCount||!row.rankings[p].includes(row.actual[p])) {
    throw new Error("Ranking incompleto, con duplicados o sin el dígito real en concurso #"+row.drawId+", R"+(p+1));
  }
  if(JSON.stringify(row.candidates[p])!==JSON.stringify(row.rankings[p].slice(0,5))) {
    throw new Error("Los cinco candidatos originales no coinciden con los primeros cinco puestos en #"+row.drawId+", R"+(p+1));
  }
}
const sha256=createHash("sha256").update(raw).digest("hex");
const rankIndex=(row:any,p:number,digit=row.actual[p])=>row.rankings[p].indexOf(digit)+1;

// Matriz descriptiva: oportunidades y aciertos de cada dígito en cada puesto.
const descriptive=Array.from({length:positions},(_,p)=>{
  const opportunities=Array.from({length:digitCount},()=>Array(rankCount).fill(0));
  const hits=Array.from({length:digitCount},()=>Array(rankCount).fill(0));
  for(const row of rows) {
    for(let digit=0;digit<digitCount;digit++) {
      const rank=rankIndex(row,p,digit)-1;
      if(rank<0)throw new Error("Dígito ausente del ranking completo.");
      opportunities[digit][rank]++;
      if(row.actual[p]===digit)hits[digit][rank]++;
    }
  }
  const byRank=Array.from({length:rankCount},(_,r)=>{
    const exposure=opportunities.reduce((s,a)=>s+a[r],0);
    const wins=hits.reduce((s,a)=>s+a[r],0);
    return {rank:r+1,opportunities:exposure,hits:wins,rate:exposure?100*wins/exposure:0};
  });
  const byDigit=Array.from({length:digitCount},(_,d)=>({
    digit:d,
    actualFrequency:hits[d].reduce((s,x)=>s+x,0),
    cells:Array.from({length:rankCount},(_,r)=>({rank:r+1,opportunities:opportunities[d][r],hits:hits[d][r],rate:opportunities[d][r]?100*hits[d][r]/opportunities[d][r]:0}))
  }));
  return {position:"R"+(p+1),n:rows.length,byRank,byDigit,originalTop5Hits:byRank.slice(0,5).reduce((s,x)=>s+x.hits,0)};
});

const trainWindow=300,testBlock=40,priorStrength=20;
if(rows.length<trainWindow+testBlock*2)throw new Error("Se requieren al menos "+(trainWindow+testBlock*2)+" sorteos para calibración y dos bloques de prueba.");
type Calibration={opportunities:number[][];hits:number[][];digitHits:number[];digitBaseRates:number[]};
function calibrate(train:any[],position:number):Calibration {
  const opportunities=Array.from({length:digitCount},()=>Array(rankCount).fill(0));
  const hits=Array.from({length:digitCount},()=>Array(rankCount).fill(0));
  const digitHits=Array(digitCount).fill(0);
  for(const row of train) {
    for(let digit=0;digit<digitCount;digit++) {
      const rank=rankIndex(row,position,digit)-1;
      opportunities[digit][rank]++;
      if(row.actual[position]===digit){hits[digit][rank]++;digitHits[digit]++;}
    }
  }
  return {opportunities,hits,digitHits,digitBaseRates:digitHits.map(x=>x/train.length)};
}
function correctedRanking(row:any,position:number,cal:Calibration) {
  const scored=row.rankings[position].map((digit:number)=>{
    const rank=rankIndex(row,position,digit)-1;
    const exposure=cal.opportunities[digit][rank];
    const score=(cal.hits[digit][rank]+priorStrength*cal.digitBaseRates[digit])/(exposure+priorStrength);
    return {digit,originalRank:rank+1,score};
  });
  return scored.sort((a,b)=>b.score-a.score||a.originalRank-b.originalRank||a.digit-b.digit);
}

const folds:any[]=[];
const selectedOriginalRankFrequency=Array.from({length:positions},()=>Array(rankCount).fill(0));
for(let start=trainWindow;start+testBlock<=rows.length;start+=testBlock) {
  const train=rows.slice(start-trainWindow,start),test=rows.slice(start,start+testBlock);
  const calibrations=Array.from({length:positions},(_,p)=>calibrate(train,p));
  const baselineByPosition=Array(positions).fill(0),correctedByPosition=Array(positions).fill(0);
  const selectedByOriginalRank=Array.from({length:positions},()=>Array(rankCount).fill(0));
  let baselineIntegral=0,correctedIntegral=0;
  const isolatedIntegralByPosition=Array(positions).fill(0);
  for(const row of test) {
    const baselineHitFlags=Array(positions).fill(false),correctedHitFlags=Array(positions).fill(false);
    for(let p=0;p<positions;p++) {
      const actualRank=rankIndex(row,p);
      const ranked=correctedRanking(row,p,calibrations[p]);
      const correctedTop5=ranked.slice(0,5);
      const baselineHit=actualRank<=5;
      const correctedHit=correctedTop5.some(x=>x.digit===row.actual[p]);
      if(baselineHit)baselineByPosition[p]++;
      if(correctedHit)correctedByPosition[p]++;
      baselineHitFlags[p]=baselineHit;
      correctedHitFlags[p]=correctedHit;
      for(const item of correctedTop5){selectedByOriginalRank[p][item.originalRank-1]++;selectedOriginalRankFrequency[p][item.originalRank-1]++;}
    }
    if(baselineHitFlags.every(Boolean))baselineIntegral++;
    if(correctedHitFlags.every(Boolean))correctedIntegral++;
    for(let p=0;p<positions;p++) if(correctedHitFlags[p]&&baselineHitFlags.every((hit,q)=>q===p||hit)) isolatedIntegralByPosition[p]++;
  }
  folds.push({
    fold:folds.length+1,
    train:{n:train.length,firstDraw:train[0].drawId,lastDraw:train.at(-1).drawId},
    test:{n:test.length,firstDraw:test[0].drawId,lastDraw:test.at(-1).drawId},
    baseline:{integralHits:baselineIntegral,byPosition:baselineByPosition},
    corrected:{integralHits:correctedIntegral,byPosition:correctedByPosition,selectedByOriginalRank},
    isolatedIntegralByPosition
  });
}
const tested=folds.reduce((s,f)=>s+f.test.n,0);
const baselineIntegral=folds.reduce((s,f)=>s+f.baseline.integralHits,0);
const correctedIntegral=folds.reduce((s,f)=>s+f.corrected.integralHits,0);
const isolatedIntegralByPosition=Array.from({length:positions},(_,p)=>folds.reduce((s,f)=>s+f.isolatedIntegralByPosition[p],0));
const foldOutcomes={wins:folds.filter(f=>f.corrected.integralHits>f.baseline.integralHits).length,ties:folds.filter(f=>f.corrected.integralHits===f.baseline.integralHits).length,losses:folds.filter(f=>f.corrected.integralHits<f.baseline.integralHits).length};
const byPosition=Array.from({length:positions},(_,p)=>{
  const baselineHits=folds.reduce((s,f)=>s+f.baseline.byPosition[p],0);
  const correctedHits=folds.reduce((s,f)=>s+f.corrected.byPosition[p],0);
  return {
    position:"R"+(p+1),baselineHits,correctedHits,
    baselineRate:100*baselineHits/tested,correctedRate:100*correctedHits/tested,
    deltaHits:correctedHits-baselineHits,
    selectedByOriginalRank:selectedOriginalRankFrequency[p].map((selected,i)=>({rank:i+1,selected}))
  };
});
const result={
  experiment:"TRIS V4 digit-by-rank efficacy matrix and walk-forward post-ranking correction",
  source:csvPath,sha256,validDraws:draws.length,evaluationDraws:rows.length,firstDraw:rows[0].drawId,lastDraw:rows.at(-1).drawId,
  rankingLength:rankCount,candidateBudget:5,descriptive,
  correction:{
    trainWindow,testBlock,priorStrength,foldCount:folds.length,testedDraws:tested,
    baseline:{integralHits:baselineIntegral,integralRate:100*baselineIntegral/tested},
    corrected:{integralHits:correctedIntegral,integralRate:100*correctedIntegral/tested},
    byPosition,isolatedIntegralByPosition:isolatedIntegralByPosition.map((hits,p)=>({position:"R"+(p+1),integralHits:hits,integralRate:100*hits/tested,deltaVsBaseline:hits-baselineIntegral})),foldOutcomes,folds
  },
  method:"For each position, the descriptive 10×10 matrix records how often each digit occupied each original V4 rank (opportunities) and how often that exact digit was the actual result (hits). In walk-forward, each digit receives a smoothed score for its current rank: (cell hits + 20 × that digit's unconditional hit rate in calibration)/(cell opportunities + 20). The ten digits are re-sorted by this digit-and-rank score; the first five form the corrected set. Each position calibrates independently on the immediately preceding 300 evaluated draws; each correction is frozen for the next 40 draws. No target/future result contributes to its own correction. V4 generators remain unchanged.",
  safeguards:[
    "V4 remains frozen; the correction is a separate post-ranking layer.",
    "Every position must contain all ten digits exactly once and the actual digit must be present.",
    "The descriptive matrix is not used to train the same-period correction.",
    "Digit-specific rank scores are calibrated independently for R1–R5.",
    "Calibration window is 300 prior evaluated draws; test block is 40 draws.",
    "A fixed prior strength of 20 opportunities shrinks sparse digit-rank cells toward that digit's own base frequency.",
    "Exactly five candidates are retained for every position.",
    "This measures historical ranking behavior and walk-forward coverage, not calibrated lottery probabilities."
  ]
};
await mkdir("reports/rank-position-correction",{recursive:true});
await writeFile("reports/rank-position-correction/latest.json",JSON.stringify(result,null,2)+"\n");
const pct=(x:number)=>x.toFixed(2)+"%";
const lines=[
  "# TRIS · matriz dígito × puesto y corrector posterior a V4","",
  "- Concursos válidos: "+draws.length,
  "- Backtest descriptivo V4: #"+result.firstDraw+"–#"+result.lastDraw+" ("+rows.length+" sorteos)",
  "- SHA-256 del CSV: "+sha256,
  "- Ranking completo: 10 dígitos por posición; Top 5 final.",
  "- Cada celda muestra aciertos / oportunidades y tasa condicionada.","",
  "## Matrices históricas por posición",
  "Una celda alta significa que ese dígito, cuando V4 lo colocó en ese puesto, acertó con mayor frecuencia. Las tasas de celdas pequeñas deben interpretarse con cautela.","",
  ...descriptive.flatMap((x:any)=>[
    "### "+x.position,"",
    "| Dígito | "+Array.from({length:rankCount},(_,i)=>"P"+(i+1)).join(" | ")+" |",
    "|---:|"+Array(rankCount).fill("---:").join("|")+"|",
    ...x.byDigit.map((d:any)=>"| "+d.digit+" | "+d.cells.map((c:any)=>c.hits+"/"+c.opportunities+" ("+pct(c.rate)+")").join(" | ")+" |"),
    "",
    "**Eficacia agregada por puesto:**",
    "",
    "| Puesto | Aciertos | Oportunidades | Tasa |",
    "|---:|---:|---:|---:|",
    ...x.byRank.map((r:any)=>"| "+r.rank+" | "+r.hits+" | "+r.opportunities+" | "+pct(r.rate)+" |"),
    ""
  ]),
  "## Prueba walk-forward del corrector",
  "- Calibración móvil: "+trainWindow+" sorteos anteriores.",
  "- Bloques de prueba: "+testBlock+" sorteos congelados.",
  "- Suavizado: 20 oportunidades previas, usando como referencia la frecuencia base de cada dígito.",
  "- Bloques: "+folds.length+"; sorteos de prueba: "+tested+".",
  "",
  "| Modelo | Aciertos integrales | Tasa integral |",
  "|---|---:|---:|",
  "| V4 original | "+baselineIntegral+"/"+tested+" | "+pct(100*baselineIntegral/tested)+" |",
  "| V4 + corrector dígito×puesto | "+correctedIntegral+"/"+tested+" | "+pct(100*correctedIntegral/tested)+" |",
  "",
  "## Resultado integral al corregir una sola posición a la vez",
  "En cada escenario solo se reemplaza el Top 5 de esa posición; las otras cuatro posiciones conservan el Top 5 original de V4.",
  "",
  "| Posición corregida | Aciertos integrales | Tasa | Diferencia vs V4 |",
  "|---|---:|---:|---:|",
  ...result.correction.isolatedIntegralByPosition.map((x:any)=>"| "+x.position+" | "+x.integralHits+"/"+tested+" | "+pct(x.integralRate)+" | "+(x.deltaVsBaseline>0?"+":"")+x.deltaVsBaseline+" |"),
  "",
  "Bloques ganados / empatados / perdidos por el corrector global: "+foldOutcomes.wins+" / "+foldOutcomes.ties+" / "+foldOutcomes.losses+".",
  "",
  "## Resultado por posición",
  "| Posición | V4 Top 5 | Corregido | Diferencia |",
  "|---|---:|---:|---:|",
  ...byPosition.map(x=>"| "+x.position+" | "+x.baselineHits+"/"+tested+" ("+pct(x.baselineRate)+") | "+x.correctedHits+"/"+tested+" ("+pct(x.correctedRate)+") | "+(x.deltaHits>0?"+":"")+x.deltaHits+" |"),
  "",
  "## De qué puestos provienen los cinco candidatos corregidos",
  "Conteo de inclusiones durante todos los sorteos de prueba. Si P6 o P7 aparecen con frecuencia, el corrector está recuperando candidatos que V4 dejaba fuera del Top 5.",
  "",
  ...byPosition.flatMap(x=>["### "+x.position,"",x.selectedByOriginalRank.map(r=>"Puesto original "+r.rank+": "+r.selected+" inclusiones").join(" · "),""]),
  "## Salvaguardas",...result.safeguards.map(x=>"- "+x)
].join("\n");
await writeFile("reports/rank-position-correction/latest.md",lines+"\n");
console.log(lines);
