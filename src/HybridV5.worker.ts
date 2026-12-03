import {buildV4Report} from "./HybridV4Panel";
type Draw={drawId:number;date?:string;digits:number[]};
type CorrectionConfig={window:number;priorStrength:number};
type Row={drawId:number;result:string;actual:number[];rankings:number[][];candidates:number[][];hits:number};
const POSITIONS=[0,1,2,3,4];
const CONFIG:CorrectionConfig[]=[
 {window:100,priorStrength:20},
 {window:100,priorStrength:50},
 {window:300,priorStrength:50},
 {window:1000,priorStrength:20},
 {window:100,priorStrength:5}
];
const BLOCK_SIZE=40;
function calibrate(rows:Row[],position:number,config:CorrectionConfig){
 const train=rows.slice(-config.window);
 if(train.length!==config.window)throw new Error("Historial insuficiente para calibrar R"+(position+1));
 const opportunities=Array.from({length:10},()=>Array(10).fill(0));
 const hits=Array.from({length:10},()=>Array(10).fill(0));
 const base=Array(10).fill(0);
 for(const row of train){
  const actual=row.actual[position];base[actual]++;
  for(let digit=0;digit<10;digit++){
   const rank=row.rankings[position].indexOf(digit);
   if(rank>=0){opportunities[digit][rank]++;if(actual===digit)hits[digit][rank]++;}
  }
 }
 return (ranking:number[])=>ranking.map((digit,index)=>({
  digit,index,
  score:(hits[digit][index]+config.priorStrength*(base[digit]/config.window))/(opportunities[digit][index]+config.priorStrength)
 })).sort((a,b)=>b.score-a.score||a.index-b.index||a.digit-b.digit).map(x=>x.digit);
}
function applyBlockCorrection(rows:Row[],start:number):number[][][]{
 const block=rows.slice(start,start+BLOCK_SIZE);
 return block.map(row=>POSITIONS.map(position=>calibrate(rows.slice(start-CONFIG[position].window,start),position,CONFIG[position])(row.rankings[position])));
}
function buildV5Report(draws:Draw[],poolSize:number,budget:number){
 const base=buildV4Report(draws,poolSize,budget,1040,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(!base||!base.forecastRankings||base.backtest.length<1040)return null;
 const rows=base.backtest as Row[];
 const corrected:Row[]=[];
 for(let start=1000;start+BLOCK_SIZE<=rows.length;start+=BLOCK_SIZE){
  const ranked=applyBlockCorrection(rows,start);
  for(let offset=0;offset<ranked.length;offset++){
   const source=rows[start+offset]!,rankings=ranked[offset],candidates=ranked[offset].map(x=>x.slice(0,5));
   corrected.push({...source,rankings,candidates,hits:candidates.filter((pool,p)=>pool.includes(source.actual[p])).length});
  }
 }
 const latestTrain=rows.slice(-1000);
 const forecastRankings=POSITIONS.map(position=>calibrate(latestTrain,position,CONFIG[position])(base.forecastRankings[position]));
 const forecast=forecastRankings.map(r=>r.slice(0,5));
 const baselineRecent=rows.slice(-20),correctedRecent=corrected.slice(-20);
 const countIntegral=(items:Row[])=>items.filter(row=>row.rankings.every((ranking,p)=>ranking.slice(0,5).includes(row.actual[p]))).length;
 const baselineByPosition=POSITIONS.map(p=>baselineRecent.filter(r=>r.candidates[p].includes(r.actual[p])).length);
 const correctedByPosition=POSITIONS.map(p=>correctedRecent.filter(r=>r.candidates[p].includes(r.actual[p])).length);
 return {latest:base.latest,nextDraw:base.nextDraw,forecast,forecastRankings,baselineRecent,correctedRecent,baselineByPosition,correctedByPosition,baselineHits:baselineByPosition.reduce((a,b)=>a+b,0),correctedHits:correctedByPosition.reduce((a,b)=>a+b,0),baselineIntegral:countIntegral(baselineRecent),correctedIntegral:countIntegral(correctedRecent),evaluated:corrected.length,firstDraw:corrected[0]?.drawId,lastDraw:corrected.at(-1)?.drawId,config:CONFIG};
}
self.onmessage=(event:MessageEvent<{draws:Draw[];poolSize:number;budget:number}>)=>{try{
 const quick=buildV4Report(event.data.draws,event.data.poolSize,event.data.budget,20,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(quick && Array.isArray(quick.forecast) && quick.latest && typeof quick.nextDraw==="number") self.postMessage({type:"preview",preview:{latest:quick.latest,nextDraw:quick.nextDraw,forecast:quick.forecast}});
 const report=buildV5Report(event.data.draws,event.data.poolSize,event.data.budget);
 self.postMessage({type:"success",report});
}catch(error){self.postMessage({type:"error",message:error instanceof Error?error.message:"Error al calcular V5"});}};
