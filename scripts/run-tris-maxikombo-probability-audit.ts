import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

type Draw={drawId:number;digits:number[]};
type BaseRow={drawId:number;actual:number[];rankings:number[][]};
const SOURCE="https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const TRAIN=1000,TEST=300,REFRESH=40,WARMUP=82;
const CONFIG=[{window:100,priorStrength:20},{window:100,priorStrength:50},{window:300,priorStrength:50},{window:1000,priorStrength:20},{window:100,priorStrength:5}];

function parseCsv(raw:string):Draw[]{
 const lines=raw.trim().split(/\r?\n/),headers=lines[0].split(","),ix=(s:string)=>headers.indexOf(s);
 return lines.slice(1).map(line=>{const c=line.split(",");return{drawId:+c[ix("CONCURSO")],digits:["R1","R2","R3","R4","R5"].map(k=>+c[ix(k)])};})
 .filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
}
function calibrate(rows:BaseRow[],p:number):number[][]{
 const cfg=CONFIG[p],train=rows.slice(-cfg.window);
 if(train.length!==cfg.window)throw Error("Historial insuficiente R"+(p+1));
 const opportunities=Array.from({length:10},()=>Array(10).fill(0)),hits=Array.from({length:10},()=>Array(10).fill(0)),base=Array(10).fill(0);
 for(const row of train){base[row.actual[p]]++;for(let rank=0;rank<10;rank++){const digit=row.rankings[p][rank];opportunities[digit][rank]++;if(row.actual[p]===digit)hits[digit][rank]++;}}
 return Array.from({length:10},(_,digit)=>Array.from({length:10},(_,rank)=>(hits[digit][rank]+cfg.priorStrength*base[digit]/cfg.window)/(opportunities[digit][rank]+cfg.priorStrength)));
}
function correctedRanking(ranking:number[],scores:number[][]):number[]{
 return ranking.map((digit,rank)=>({digit,rank,score:scores[digit][rank]})).sort((a,b)=>b.score-a.score||a.rank-b.rank||a.digit-b.digit).map(x=>x.digit);
}
type Acc={n:number;brier:number;logLoss:number;top1:number;top3:number;top5:number;bins:{n:number;prob:number;hit:number}[]};
function fresh():Acc{return{n:0,brier:0,logLoss:0,top1:0,top3:0,top5:0,bins:Array.from({length:10},()=>({n:0,prob:0,hit:0}))};}
function add(a:Acc,probs:number[],actual:number[],ranking:number[],digit:number){
 a.n++;let b=0;for(let d=0;d<10;d++){const y=d===digit?1:0;b+=(probs[d]-y)**2;}a.brier+=b;a.logLoss-=Math.log(Math.max(1e-15,probs[digit]));
 const pos=ranking.indexOf(digit);if(pos===0)a.top1++;if(pos<3)a.top3++;if(pos<5)a.top5++;
 for(let d=0;d<10;d++){const p=Math.max(0,Math.min(0.999999,probs[d])),idx=Math.min(9,Math.floor(p*10)),bin=a.bins[idx];bin.n++;bin.prob+=p;if(d===digit)bin.hit++;}
}
function summarize(a:Acc){
 const bins=a.bins.map((b,i)=>({bin:(i/10).toFixed(1)+"–"+((i+1)/10).toFixed(1),n:b.n,meanProbability:b.n?b.prob/b.n:0,observedFrequency:b.n?b.hit/b.n:0}));
 const ece=bins.reduce((s,b)=>s+b.n/a.n*Math.abs(b.meanProbability-b.observedFrequency),0);
 return{observations:a.n,multiclassBrier:a.brier/a.n,logLoss:a.logLoss/a.n,top1Rate:a.top1/a.n,top3Rate:a.top3/a.n,top5Rate:a.top5/a.n,ece,bins};
}
async function main(){
 const response=await fetch(SOURCE,{cache:"no-store"});if(!response.ok)throw Error("Tris.csv HTTP "+response.status);
 const csv=await response.text(),sourceSha256=createHash("sha256").update(csv,"utf8").digest("hex"),draws=parseCsv(csv),needed=TRAIN+TEST;
 if(draws.length<needed+WARMUP)throw Error("Historial insuficiente");
 const targets=draws.slice(-TEST);for(let i=1;i<targets.length;i++)if(targets[i].drawId!==targets[i-1].drawId+1)throw Error("Los 300 sorteos no son consecutivos.");
 const modelDraws=draws.slice(-(needed+WARMUP));
 const base=buildV4Report(modelDraws,3,3,needed,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(!Array.isArray(base?.backtest)||base.backtest.length!==needed)throw Error("V4 no devolvió 1,300 rankings.");
 const rows=base.backtest as BaseRow[];
 let calibration=Array.from({length:5},(_,p)=>calibrate(rows.slice(0,TRAIN),p));
 const metrics=Array.from({length:5},()=>({uniform:fresh(),rawRank:fresh(),calibrated:fresh()}));
 const positionDetails:any[]=[];
 for(let t=0;t<TEST;t++){
  const row=rows[TRAIN+t],actual=targets[t].digits;
  for(let p=0;p<5;p++){
   const raw=row.rankings[p],corrected=correctedRanking(raw,calibration[p]);
   const rawProb=Array(10).fill(0);raw.forEach((digit,rank)=>rawProb[digit]=1/(1+rank));
   const rawTotal=rawProb.reduce((s,x)=>s+x,0);for(let d=0;d<10;d++)rawProb[d]/=rawTotal;
   const calibrated=Array.from({length:10},(_,d)=>calibration[p][d][raw.indexOf(d)]);
   const total=calibrated.reduce((s,x)=>s+x,0);for(let d=0;d<10;d++)calibrated[d]/=total;
   const uniform=Array(10).fill(0.1),digit=actual[p];
   add(metrics[p].uniform,uniform,actual,raw,digit);
   add(metrics[p].rawRank,rawProb,actual,raw,digit);
   add(metrics[p].calibrated,calibrated,actual,corrected,digit);
  }
  if((t+1)%REFRESH===0){const available=rows.slice(0,TRAIN+t+1).slice(-TRAIN);calibration=Array.from({length:5},(_,p)=>calibrate(available,p));}
 }
 for(let p=0;p<5;p++)positionDetails.push({position:"R"+(p+1),calibrationWindow:CONFIG[p].window,priorStrength:CONFIG[p].priorStrength,uniform:summarize(metrics[p].uniform),rawV5Rank:summarize(metrics[p].rawRank),calibrated:summarize(metrics[p].calibrated)});
 const overall:any={};for(const key of ["uniform","rawRank","calibrated"]){const combined=fresh();for(let p=0;p<5;p++){const a=metrics[p][key as keyof typeof metrics[0]];combined.n+=a.n;combined.brier+=a.brier;combined.logLoss+=a.logLoss;combined.top1+=a.top1;combined.top3+=a.top3;combined.top5+=a.top5;for(let i=0;i<10;i++){combined.bins[i].n+=a.bins[i].n;combined.bins[i].prob+=a.bins[i].prob;combined.bins[i].hit+=a.bins[i].hit;}}overall[key]=summarize(combined);}
 const report={study:"Maxi Kombo · auditoría de calibración probabilística por posición",sourceSha256,firstDrawId:targets[0].drawId,lastDrawId:targets.at(-1)!.drawId,evaluatedDraws:TEST,warmupDraws:WARMUP,initialTrainingDraws:TRAIN,refreshEvery:REFRESH,method:"Probabilidades calibradas con tasas históricas por dígito y rango; actualización cada 40 sorteos. Evaluación estrictamente walk-forward.",metricsDefinition:{multiclassBrier:"Promedio de la suma de errores cuadrados sobre los 10 dígitos; menor es mejor.",logLoss:"Promedio de -ln(probabilidad del dígito observado); menor es mejor.",ece:"Error de calibración esperado agrupando probabilidades individuales en 10 intervalos.",top5Rate:"Frecuencia con que el dígito observado aparece en los primeros cinco lugares."},overall,positions:positionDetails,decisionRule:"No usar la señal para ordenar boletos salvo que mejore Brier y Log Loss frente a uniforme y ranking original, y mantenga la mejora por posición sin degradar cobertura Top 5."};
 await writeFile("tris-maxikombo-calibration-audit.json",JSON.stringify(report,null,2)+"\n");
 console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
