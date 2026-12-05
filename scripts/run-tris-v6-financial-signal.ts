import { appendFile, writeFile } from "node:fs/promises";
import { buildV4Report } from "../src/HybridV4Panel";
import { buildIntegratedPosition, INTEGRATED_POOL_IDS } from "../src/research/contour-equilibrium-integration";

type Draw = { drawId: number; date?: string; digits: number[] };
type BaseRow = { drawId: number; result: string; actual: number[]; rankings: number[][] };
const SOURCE = "https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const TRAIN = 1000, TEST = 30, POOL_SIZE = 5, V4_POOL_SIZE = 3, BUDGET = 5;
const CONFIG = [
  { window: 100, priorStrength: 20 }, { window: 100, priorStrength: 50 },
  { window: 300, priorStrength: 50 }, { window: 1000, priorStrength: 20 },
  { window: 100, priorStrength: 5 },
];
const POOL_LABELS: Record<string,string> = {
  frequency:"Frecuencia", "long-absence":"Ausencia larga", "short-absence":"Ausencia corta",
  balanced:"Balanceado", "recent-frequency":"Frecuencia reciente", "balanced-80-20":"Balance 20/80",
  "balanced-70-30":"Balance 30/70", final:"Final", p2:"Pool 2", p3:"Pool 3",
  p4:"Pool 4", p5:"Pool 5", p6:"Pool 6", p7:"Pool 7",
};
const FINANCIAL_GROSS: Record<string,number> = {
  frequency:7180.60, "long-absence":1794.60, "short-absence":2181.40,
  balanced:2034.20, "recent-frequency":2173.80, "balanced-80-20":2022.60,
  "balanced-70-30":833.60, final:1122.60, p2:1009.40, p3:1961.00,
  p4:3478.40, p5:3871.40, p6:835.40, p7:1205.80,
};
const WEIGHT_TOTAL = INTEGRATED_POOL_IDS.reduce((n,id)=>n+FINANCIAL_GROSS[id],0);
const WEIGHTS = Object.fromEntries(INTEGRATED_POOL_IDS.map(id=>[id,FINANCIAL_GROSS[id]/WEIGHT_TOTAL])) as Record<string,number>;

function parseCsv(raw:string):Draw[] {
  const lines=raw.trim().split(/\r?\n/), header=lines[0].split(",");
  const ix=(name:string)=>header.indexOf(name);
  return lines.slice(1).map(line=>{
    const c=line.split(",");
    return {drawId:Number(c[ix("CONCURSO")]),digits:["R1","R2","R3","R4","R5"].map(k=>Number(c[ix(k)])),date:c[ix("FECHA")]};
  }).filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
}
function calibrate(rows:BaseRow[],p:number):number[][] {
  const cfg=CONFIG[p], train=rows.slice(-cfg.window);
  if(train.length!==cfg.window) throw new Error("Historial insuficiente para calibrar V5 en R"+(p+1));
  const opportunities=Array.from({length:10},()=>Array(10).fill(0));
  const hits=Array.from({length:10},()=>Array(10).fill(0));
  const base=Array(10).fill(0);
  for(const row of train){
    const actual=row.actual[p]; base[actual]++;
    for(let rank=0;rank<10;rank++){
      const digit=row.rankings[p][rank]; opportunities[digit][rank]++;
      if(actual===digit) hits[digit][rank]++;
    }
  }
  return Array.from({length:10},(_,digit)=>Array.from({length:10},(_,rank)=>
    (hits[digit][rank]+cfg.priorStrength*(base[digit]/cfg.window))/(opportunities[digit][rank]+cfg.priorStrength)
  ));
}
function correct(ranking:number[],scores:number[][]):number[] {
  return ranking.map((digit,index)=>({digit,index,score:scores[digit][index]}))
    .sort((a,b)=>b.score-a.score||a.index-b.index||a.digit-b.digit).map(x=>x.digit);
}
function rankScores(rankings:Record<string,number[][]>,p:number,weighted:boolean):number[] {
  const scores=Array(10).fill(0);
  for(const id of INTEGRATED_POOL_IDS){
    const ranking=rankings[id][p], weight=weighted?WEIGHTS[id]:1/INTEGRATED_POOL_IDS.length;
    ranking.forEach((digit,index)=>{scores[digit]+=weight*(10-index)/10;});
  }
  return scores;
}
function order(scores:number[]):number[] {
  return Array.from({length:10},(_,digit)=>({digit,score:scores[digit]}))
    .sort((a,b)=>b.score-a.score||a.digit-b.digit).map(x=>x.digit);
}
function summarize(actual:number[][], models:Record<string,number[][][][]>) {
  const out:Record<string,any>={};
  for(const [id,byDraw] of Object.entries(models)){
    const byPosition=Array.from({length:5},()=>({top1:0,top3:0,top5:0}));
    let integral=0;
    for(let t=0;t<actual.length;t++){
      let all=true;
      for(let p=0;p<5;p++){
        const ranking=byDraw[t][p], winner=actual[t][p];
        const hit1=ranking[0]===winner, hit3=ranking.slice(0,3).includes(winner), hit5=ranking.slice(0,5).includes(winner);
        byPosition[p].top1+=Number(hit1); byPosition[p].top3+=Number(hit3); byPosition[p].top5+=Number(hit5);
        all=all&&hit5;
      }
      integral+=Number(all);
    }
    out[id]={byPosition,integralHits:integral,testedDraws:actual.length,top5PositionHits:byPosition.reduce((n,x)=>n+x.top5,0)};
  }
  return out;
}
async function main(){
  const response=await fetch(SOURCE,{cache:"no-store"});
  if(!response.ok) throw new Error("No se pudo descargar Tris.csv: HTTP "+response.status);
  const draws=parseCsv(await response.text());
  if(draws.length<TRAIN+TEST+82) throw new Error("Historial insuficiente para prueba walk-forward.");
  const tested=draws.slice(-TEST);
  for(let i=1;i<tested.length;i++) if(tested[i].drawId!==tested[i-1].drawId+1) throw new Error("Los últimos 30 concursos no son consecutivos.");
  const baseReport=buildV4Report(draws,V4_POOL_SIZE,BUDGET,TRAIN+TEST,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
  if(!baseReport||baseReport.backtest.length!==TRAIN+TEST) throw new Error("V4 no devolvió exactamente 1,030 rankings base.");
  const baseRows=baseReport.backtest as BaseRow[];
  const calibrationByPosition=Array.from({length:5},(_,p)=>calibrate(baseRows.slice(0,TRAIN),p));
  const models:Record<string,number[][][][]>={frequency:[],equalConsensus:[],weightedConsensus:[],v5:[],v6:[]};
  const actual:number[][]=[];
  for(let t=0;t<TEST;t++){
    const targetIndex=draws.length-TEST+t, history=draws.slice(0,targetIndex), target=draws[targetIndex];
    const poolRankings:Record<string,number[][]>={};
    for(let p=0;p<5;p++){
      const result=buildIntegratedPosition(history.map(d=>d.digits[p] as any),p as any,POOL_SIZE);
      for(const id of INTEGRATED_POOL_IDS) (poolRankings[id]??=[[],[],[],[],[]])[p]=result.pools[id];
    }
    const v5=Array.from({length:5},(_,p)=>correct(baseRows[TRAIN+t].rankings[p],calibrationByPosition[p]));
    const equal=Array.from({length:5},(_,p)=>order(rankScores(poolRankings,p,false)));
    const weighted=Array.from({length:5},(_,p)=>order(rankScores(poolRankings,p,true)));
    const v6=Array.from({length:5},(_,p)=>{
      const poolScore=rankScores(poolRankings,p,true);
      const max=Math.max(...poolScore), min=Math.min(...poolScore);
      const normalized=max>min?poolScore.map(x=>(x-min)/(max-min)):poolScore.map(()=>0.5);
      const v5Score=Array(10).fill(0);
      v5[p].forEach((digit,index)=>{v5Score[digit]=(10-index)/10;});
      return order(v5Score.map((x,d)=>0.5*x+0.5*normalized[d]));
    });
    models.frequency.push(Array.from({length:5},(_,p)=>poolRankings.frequency[p]));
    models.equalConsensus.push(equal); models.weightedConsensus.push(weighted);
    models.v5.push(v5); models.v6.push(v6); actual.push(target.digits);
  }
  const results=summarize(actual,models);
  const report={
    study:"TRIS · señal financiera ponderada de 14 pools → V6 experimental",
    firstTestDraw:tested[0].drawId,lastTestDraw:tested.at(-1)!.drawId,testedDraws:TEST,
    trainingDraws:TRAIN,poolSize:POOL_SIZE,
    weightsSource:"Premios brutos regulares de la validación financiera MaxiCombo de 30 sorteos; pesos normalizados a 100%.",
    weightTotalGross:WEIGHT_TOTAL,
    weights:INTEGRATED_POOL_IDS.map(id=>({id,label:POOL_LABELS[id],gross:FINANCIAL_GROSS[id],weight:WEIGHTS[id]})),
    v6Rule:"V6 experimental = 50% score ordinal de V5 corregido + 50% score ordinal de la señal financiera ponderada de los 14 pools. Pesos financieros fijos; no se optimiza lambda en holdout.",
    methodology:"Walk-forward estricto: cada pool usa solo historial anterior al sorteo objetivo. V5 se calibra con los 1,000 rankings V4 previos al bloque de prueba y se congela durante los últimos 30 sorteos. Se comparan Frecuencia, consenso igualitario, consenso financiero ponderado, V5 y V6.",
    results
  };
  await writeFile("tris-v6-financial-signal-report.json",JSON.stringify(report,null,2)+"\n");
  const pct=(n:number)=>((n/TEST)*100).toFixed(1)+"%";
  const modelRows=Object.entries(results).map(([id,r]:[string,any])=>{
    const a=r.byPosition;
    return "| "+id+" | "+a.reduce((n,x)=>n+x.top1,0)+"/150 | "+a.reduce((n,x)=>n+x.top3,0)+"/150 | "+r.top5PositionHits+"/150 | "+r.integralHits+"/"+TEST+" |";
  });
  const positionRows=Object.entries(results).flatMap(([id,r]:[string,any])=>r.byPosition.map((x:any,p:number)=>
    "| "+id+" | R"+(p+1)+" | "+x.top1+"/"+TEST+" ("+pct(x.top1)+") | "+x.top3+"/"+TEST+" ("+pct(x.top3)+") | "+x.top5+"/"+TEST+" ("+pct(x.top5)+") |"));
  const weightRows=report.weights.map(x=>"| "+x.label+" | $"+x.gross.toFixed(2)+" | "+(x.weight*100).toFixed(2)+"% |");
  const lines=["# TRIS · señal financiera ponderada → V6 experimental","","Concursos #"+report.firstTestDraw+"–#"+report.lastTestDraw+" · "+TEST+" sorteos · entrenamiento V5: "+TRAIN,"","## Pesos financieros congelados","| Pool | Premio bruto | Peso |","|---|---:|---:|",...weightRows,"","## Comparación walk-forward","| Modelo | Top 1 total | Top 3 total | Top 5 total | Acierto integral Top 5 |","|---|---:|---:|---:|---:|",...modelRows,"","## Lectura por posición","| Modelo | Posición | Top 1 | Top 3 | Top 5 |","|---|---|---:|---:|---:|",...positionRows,"","El bloque de prueba no se utiliza para ajustar los pesos ni la mezcla 50/50. Resultados descriptivos; 30 sorteos no bastan para declarar superioridad estable."].join("\n");
  if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,lines+"\n");
  console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
