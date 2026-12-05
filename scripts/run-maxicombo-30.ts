import { appendFile, writeFile } from "node:fs/promises";
import { buildV4Report } from "../src/HybridV4Panel";
import { buildIntegratedPosition, INTEGRATED_POOL_IDS } from "../src/research/contour-equilibrium-integration";

type Draw={drawId:number;date?:string;digits:number[]};
type BaseRow={drawId:number;result:string;actual:number[];rankings:number[][]};
type Model={id:string;label:string;kind:"pool"|"v5"};
const SOURCE="https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const CONFIG=[{window:100,priorStrength:20},{window:100,priorStrength:50},{window:300,priorStrength:50},{window:1000,priorStrength:20},{window:100,priorStrength:5}];
const TRAIN=1000, TEST=30, POOL_SIZE=5, V4_POOL_SIZE=3, BUDGET=5;
const POOL_LABELS:Record<string,string>={
 frequency:"Frecuencia", "long-absence":"Ausencia larga", "short-absence":"Ausencia corta",
 balanced:"Balanceado", "recent-frequency":"Frecuencia reciente", "balanced-80-20":"Balance 20/80",
 "balanced-70-30":"Balance 30/70", final:"Final", p2:"Pool 2", p3:"Pool 3", p4:"Pool 4",
 p5:"Pool 5", p6:"Pool 6", p7:"Pool 7"
};
const MODES=[
 {id:"directa5",label:"Directa 5",slots:[0,1,2,3,4],actual:[0,1,2,3,4],regular:1000,gold:2409.64},
 {id:"inversa5",label:"Inversa 5",slots:[0,1,2,3,4],actual:[4,3,2,1,0],regular:1000,gold:2409.64},
 {id:"directa4-inicial",label:"Directa 4 inicial",slots:[0,1,2,3],actual:[0,1,2,3],regular:100,gold:240.96},
 {id:"directa4-final",label:"Directa 4 final",slots:[1,2,3,4],actual:[1,2,3,4],regular:100,gold:240.96},
 {id:"inversa4",label:"Inversa 4",slots:[0,1,2,3],actual:[4,3,2,1],regular:100,gold:240.96},
 {id:"directa4-extremos",label:"Directa 4 extremos",slots:[0,1,3,4],actual:[0,1,3,4],regular:100,gold:240.96},
 {id:"directa3-inicial",label:"Directa 3 inicial",slots:[0,1,2],actual:[0,1,2],regular:10,gold:24.10},
 {id:"directa3-central",label:"Directa 3 central",slots:[1,2,3],actual:[1,2,3],regular:10,gold:24.10},
 {id:"directa3-final",label:"Directa 3 final",slots:[2,3,4],actual:[2,3,4],regular:10,gold:24.10},
 {id:"inversa3",label:"Inversa 3",slots:[0,1,2],actual:[2,1,0],regular:10,gold:24.10},
 {id:"directa3-nones",label:"Directa 3 nones",slots:[0,2,4],actual:[0,2,4],regular:10,gold:24.10},
 {id:"par-inicial",label:"Par inicial",slots:[0,1],actual:[0,1],regular:6,gold:14.46},
 {id:"inversa-par-inicial",label:"Inversa par inicial",slots:[0,1],actual:[1,0],regular:6,gold:14.46},
 {id:"par-lateral-izq",label:"Par lateral izquierdo",slots:[1,2],actual:[1,2],regular:6,gold:14.46},
 {id:"par-lateral-der",label:"Par lateral derecho",slots:[2,3],actual:[2,3],regular:6,gold:14.46},
 {id:"par-final",label:"Par final",slots:[3,4],actual:[3,4],regular:6,gold:14.46},
 {id:"inversa-par-final",label:"Inversa par final",slots:[3,4],actual:[4,3],regular:6,gold:14.46},
 {id:"par-laterales",label:"Par laterales",slots:[0,4],actual:[0,4],regular:6,gold:14.46},
 {id:"digito-inicial",label:"Dígito inicial",slots:[0],actual:[0],regular:0.60,gold:1.45},
 {id:"digito-2",label:"Segundo dígito",slots:[1],actual:[1],regular:0.60,gold:1.45},
 {id:"digito-3",label:"Tercer dígito",slots:[2],actual:[2],regular:0.60,gold:1.45},
 {id:"digito-4",label:"Cuarto dígito",slots:[3],actual:[3],regular:0.60,gold:1.45},
 {id:"digito-final",label:"Dígito final",slots:[4],actual:[4],regular:0.60,gold:1.45}
] as const;
const PICKS_PER_DRAW=MODES.reduce((sum,m)=>sum+5**m.slots.length,0);
function parseCsv(raw:string):Draw[]{
 const lines=raw.trim().split(/\r?\n/),header=lines[0].split(",");
 const ix=(name:string)=>header.indexOf(name);
 return lines.slice(1).map(line=>{
  const c=line.split(",");
  return {drawId:Number(c[ix("CONCURSO")]),digits:["R1","R2","R3","R4","R5"].map(k=>Number(c[ix(k)])),date:c[ix("FECHA")]};
 }).filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
}
function calibration(rows:BaseRow[],p:number):number[][]{
 const cfg=CONFIG[p],train=rows.slice(-cfg.window);
 if(train.length!==cfg.window)throw new Error("V5: no hay historial suficiente para calibrar R"+(p+1));
 const opportunities=Array.from({length:10},()=>Array(10).fill(0));
 const hits=Array.from({length:10},()=>Array(10).fill(0));
 const base=Array(10).fill(0);
 for(const row of train){
  const actual=row.actual[p];base[actual]++;
  for(let rank=0;rank<10;rank++){const digit=row.rankings[p][rank];opportunities[digit][rank]++;if(actual===digit)hits[digit][rank]++;}
 }
 return Array.from({length:10},(_,digit)=>Array.from({length:10},(_,rank)=>
  (hits[digit][rank]+cfg.priorStrength*(base[digit]/cfg.window))/(opportunities[digit][rank]+cfg.priorStrength)
 ));
}
function correct(ranking:number[],scores:number[][]):number[]{
 return ranking.map((digit,index)=>({digit,index,score:scores[digit][index]}))
  .sort((a,b)=>b.score-a.score||a.index-b.index||a.digit-b.digit).map(x=>x.digit);
}
function summarize(draws:Draw[],models:Model[],predictions:Map<string,number[][][]>){
 const rows:any[]=[];
 for(const model of models){
  const byMode=MODES.map(m=>({id:m.id,label:m.label,picksPerDraw:5**m.slots.length,hits:0,regularGross:0,goldGross:0}));
  let regularGross=0,goldGross=0,winningDraws=0,winningModes=0;
  for(let t=0;t<TEST;t++){
   const actual=draws[draws.length-TEST+t].digits,candidates=predictions.get(model.id)![t];
   let drawWon=false;
   MODES.forEach((m,j)=>{
    const hit=m.slots.every((slot,i)=>candidates[slot].includes(actual[m.actual[i]]));
    if(hit){drawWon=true;winningModes++;byMode[j].hits++;byMode[j].regularGross+=m.regular;byMode[j].goldGross+=m.gold;regularGross+=m.regular;goldGross+=m.gold;}
   });
   if(drawWon)winningDraws++;
  }
  const investment=PICKS_PER_DRAW*TEST;
  rows.push({id:model.id,label:model.label,investment,regularGross,regularNet:regularGross-investment,regularRoiPct:(regularGross/investment-1)*100,goldGross,goldNet:goldGross-investment,goldRoiPct:(goldGross/investment-1)*100,winningDraws,winningModes,byMode});
 }
 return rows;
}
async function main(){
 const response=await fetch(SOURCE,{cache:"no-store"});
 if(!response.ok)throw new Error("No se pudo descargar Tris.csv: HTTP "+response.status);
 const draws=parseCsv(await response.text());
 if(draws.length<TRAIN+TEST+82)throw new Error("Historial insuficiente para la prueba.");
 const tested=draws.slice(-TEST),first=tested[0].drawId,last=tested.at(-1)!.drawId;
 for(let i=1;i<tested.length;i++)if(tested[i].drawId!==tested[i-1].drawId+1)throw new Error("Los últimos 30 concursos no son consecutivos.");
 const baseReport=buildV4Report(draws,V4_POOL_SIZE,BUDGET,TRAIN+TEST,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(!baseReport||baseReport.backtest.length!==TRAIN+TEST)throw new Error("V4 no devolvió exactamente 1,030 rankings base.");
 const baseRows=baseReport.backtest as BaseRow[];
 const calibrationByPosition=Array.from({length:5},(_,p)=>calibration(baseRows.slice(0,TRAIN),p));
 const v5Rows=baseRows.slice(TRAIN).map(row=>({row,candidates:Array.from({length:5},(_,p)=>correct(row.rankings[p],calibrationByPosition[p]).slice(0,5))}));
 const models:Model[]=INTEGRATED_POOL_IDS.map(id=>({id,label:POOL_LABELS[id],kind:"pool"}));
 models.push({id:"v5",label:"V5 · corrección de V4",kind:"v5"});
 const predictions=new Map<string,number[][][]>();
 for(const model of models)predictions.set(model.id,[]);
 for(let t=0;t<TEST;t++){
  const targetIndex=draws.length-TEST+t,history=draws.slice(0,targetIndex);
  const poolCandidates:Record<string,number[][]>={};
  for(let p=0;p<5;p++){
   const result=buildIntegratedPosition(history.map(d=>d.digits[p] as any),p as any,POOL_SIZE);
   for(const id of INTEGRATED_POOL_IDS)(poolCandidates[id]??=[[],[],[],[],[]])[p]=result.pools[id];
  }
  for(const model of models){
   const candidates=model.id==="v5"?v5Rows[t].candidates:poolCandidates[model.id];
   predictions.get(model.id)!.push(candidates);
  }
 }
 const results=summarize(draws,models,predictions);
 results.sort((a,b)=>b.regularRoiPct-a.regularRoiPct);
 const report={source:SOURCE,latestDraw:last,firstTestDraw:first,lastTestDraw:last,testedDraws:TEST,candidateCountPerPosition:POOL_SIZE,modelsCompared:models.length,modalities:MODES.length,picksPerDrawPerModel:PICKS_PER_DRAW,investmentPerModel:PICKS_PER_DRAW*TEST,methodology:"Strict walk-forward. Each pool and V5 ranking uses only draws before the target. V5 is calibrated from the immediately preceding 1,000 V4 baseline rows and held fixed across this 30-draw block, matching the V5 1,000-row calibration window without recalibrating on test results.",prizeColumns:"Regular and Bola de Oro reported separately.",results};
 console.log(JSON.stringify(report,null,2));
 await writeFile("maxicombo-30-report.json",JSON.stringify(report,null,2)+"\\n");
 const summary=["# MaxiCombo · comparación económica 30 sorteos","", "Concursos #"+first+"–#"+last+" · "+TEST+" sorteos · "+models.length+" estrategias · "+POOL_SIZE+" candidatos por posición.","Inversión por estrategia: $"+(PICKS_PER_DRAW*TEST).toLocaleString("en-US")+" MXN ("+PICKS_PER_DRAW+" picks por sorteo).","", "| Estrategia | Premio regular | Neto regular | ROI regular | Bola de Oro | Neto oro | ROI oro | Sorteos con premio |","|---|---:|---:|---:|---:|---:|---:|---:|",...results.map(r=>"| "+r.label+" | $"+r.regularGross.toFixed(2)+" | $"+r.regularNet.toFixed(2)+" | "+r.regularRoiPct.toFixed(2)+"% | $"+r.goldGross.toFixed(2)+" | $"+r.goldNet.toFixed(2)+" | "+r.goldRoiPct.toFixed(2)+"% | "+r.winningDraws+"/"+TEST+" |"),"","## Detalle de modalidades por estrategia","El JSON de ejecución contiene aciertos y premios brutos por cada una de las 23 modalidades."].join("\n");
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+"\n");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
