import {buildV4Report} from "./HybridV4Panel";
type Draw={drawId:number;date?:string;digits:number[]};
type CorrectionConfig={window:number;priorStrength:number};
type BaseRow={drawId:number;result:string;actual:number[];rankings:number[][]};
type Row=BaseRow&{candidates:number[][];hits:number};
type Cache={
 schemaVersion:2;poolSize:number;budget:number;latestDrawId:number;datasetCount:number;datasetFingerprint:string;sourceSha256:string|null;
 baselineRows:BaseRow[];correctedRecent:Row[];calibration:number[][][];blockCount:number;
 latest:{drawId:number;digits:number[]};nextDraw:number;forecast:number[][];forecastRankings:number[][];
};
const POSITIONS=[0,1,2,3,4];
const CONFIG:CorrectionConfig[]=[
 {window:100,priorStrength:20},
 {window:100,priorStrength:50},
 {window:300,priorStrength:50},
 {window:1000,priorStrength:20},
 {window:100,priorStrength:5}
];
const TRAINING_WINDOW=1000;
const RECENT_WINDOW=30;
const BLOCK_SIZE=40;
const options={includeR5Diagnostics:false,includeExtendedComparison:false};
function compactRow(row:any):BaseRow{
 return {drawId:row.drawId,result:row.result,actual:row.actual.slice(),rankings:row.rankings.map((ranking:number[])=>ranking.slice())};
}
function buildCalibration(rows:BaseRow[],position:number,config:CorrectionConfig):number[][]{
 const train=rows.slice(-config.window);
 if(train.length!==config.window)throw new Error("Historial insuficiente para calibrar R"+(position+1));
 const opportunities=Array.from({length:10},()=>Array(10).fill(0));
 const hits=Array.from({length:10},()=>Array(10).fill(0));
 const base=Array(10).fill(0);
 for(const row of train){
  const actual=row.actual[position];base[actual]++;
  for(let rank=0;rank<10;rank++){
   const digit=row.rankings[position][rank];
   opportunities[digit][rank]++;
   if(actual===digit)hits[digit][rank]++;
  }
 }
 return Array.from({length:10},(_,digit)=>Array.from({length:10},(_,rank)=>
  (hits[digit][rank]+config.priorStrength*(base[digit]/config.window))/(opportunities[digit][rank]+config.priorStrength)
 ));
}
function buildAllCalibrations(rows:BaseRow[]):number[][][]{
 return POSITIONS.map(position=>buildCalibration(rows,position,CONFIG[position]));
}
function applyCalibration(ranking:number[],scores:number[][]):number[]{
 return ranking.map((digit,index)=>({digit,index,score:scores[digit][index]}))
  .sort((a,b)=>b.score-a.score||a.index-b.index||a.digit-b.digit).map(x=>x.digit);
}
function correctRow(source:BaseRow,calibration:number[][][]):Row{
 const rankings=POSITIONS.map(position=>applyCalibration(source.rankings[position],calibration[position]));
 const candidates=rankings.map(ranking=>ranking.slice(0,5));
 return {...source,rankings,candidates,hits:candidates.filter((pool,p)=>pool.includes(source.actual[p])).length};
}
function reportFromCache(cache:Cache){
 const recent=cache.correctedRecent;
 return {
  latest:cache.latest,nextDraw:cache.nextDraw,forecast:cache.forecast,forecastRankings:cache.forecastRankings,
  correctedRecent:recent,evaluated:recent.length,firstDraw:recent[0]?.drawId,lastDraw:recent.at(-1)?.drawId,config:CONFIG
 };
}
async function fingerprintDraws(draws:Draw[]):Promise<string>{
 const canonical=draws.map(draw=>[draw.drawId,draw.digits.join(""),draw.date??""].join("|")).join("\n")+"\n";
 const bytes=new TextEncoder().encode(canonical);
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest)).map(value=>value.toString(16).padStart(2,"0")).join("");
}
function validCache(cache:any,poolSize:number,budget:number):cache is Cache{
 return !!cache&&cache.schemaVersion===2&&cache.poolSize===poolSize&&cache.budget===budget&&
  Number.isInteger(cache.latestDrawId)&&Number.isInteger(cache.datasetCount)&&
  Array.isArray(cache.baselineRows)&&cache.baselineRows.length===TRAINING_WINDOW&&
  Array.isArray(cache.correctedRecent)&&cache.correctedRecent.length<=RECENT_WINDOW&&
  Array.isArray(cache.calibration)&&cache.calibration.length===5&&
  Number.isInteger(cache.blockCount)&&cache.blockCount>=0&&cache.blockCount<BLOCK_SIZE&&
  Array.isArray(cache.forecast)&&cache.forecast.length===5&&
  Array.isArray(cache.forecastRankings)&&cache.forecastRankings.length===5&&
  typeof cache.datasetFingerprint==="string";
}
function createCache(base:any,baselineRows:BaseRow[],correctedRecent:Row[],calibration:number[][][],blockCount:number,poolSize:number,budget:number,datasetFingerprint:string, datasetCount:number,sourceSha256:string|null):Cache{
 const forecastRankings=POSITIONS.map(position=>applyCalibration(base.forecastRankings[position],calibration[position]));
 return {
  schemaVersion:2,poolSize,budget,latestDrawId:base.latest.drawId,datasetCount,datasetFingerprint,sourceSha256,
  baselineRows:baselineRows.slice(-TRAINING_WINDOW),correctedRecent:correctedRecent.slice(-RECENT_WINDOW),
  calibration,blockCount,latest:base.latest,nextDraw:base.nextDraw,forecastRankings,
  forecast:forecastRankings.map(ranking=>ranking.slice(0,5))
 };
}
async function buildInitialCache(draws:Draw[],poolSize:number,budget:number,sourceSha256:string|null):Promise<Cache>{
 const bootstrapWindow=TRAINING_WINDOW+BLOCK_SIZE;
 const base=buildV4Report(draws,poolSize,budget,bootstrapWindow,options) as any;
 if(!base||!Array.isArray(base.backtest)||base.backtest.length<bootstrapWindow){
  throw new Error("Se requieren al menos 1,040 sorteos evaluables para inicializar la ventana V5.");
 }
 const allBaselineRows:BaseRow[]=base.backtest.map(compactRow);
 const firstBlockTraining=allBaselineRows.slice(0,TRAINING_WINDOW);
 const firstBlockCalibration=buildAllCalibrations(firstBlockTraining);
 const correctedBlock=allBaselineRows.slice(TRAINING_WINDOW).map(row=>correctRow(row,firstBlockCalibration));
 const correctedRecent=correctedBlock.slice(-RECENT_WINDOW);
 const baselineRows=allBaselineRows.slice(-TRAINING_WINDOW);
 const nextBlockCalibration=buildAllCalibrations(baselineRows);
 const fingerprint=await fingerprintDraws(draws);
 return createCache(base,baselineRows,correctedRecent,nextBlockCalibration,0,poolSize,budget,fingerprint,draws.length,sourceSha256);
}
async function updateCache(draws:Draw[],cache:Cache,poolSize:number,budget:number,sourceSha256:string|null):Promise<Cache>{
 const cachedIndex=draws.findIndex(draw=>draw.drawId===cache.latestDrawId);
 if(cachedIndex<0||cachedIndex+1!==cache.datasetCount) throw new Error("La caché V5 no coincide con el historial actual. Se canceló la reconstrucción histórica para proteger el navegador.");
 const prefixFingerprint=await fingerprintDraws(draws.slice(0,cachedIndex+1));
 if(prefixFingerprint!==cache.datasetFingerprint) throw new Error("El historial previo a la caché cambió. Se canceló la reconstrucción histórica para proteger el navegador.");
 const pending=draws.slice(cachedIndex+1);
 if(!pending.length)return cache;
 let baselineRows=cache.baselineRows.slice();
 let correctedRecent=cache.correctedRecent.slice();
 let calibration=cache.calibration.map(position=>position.map(row=>row.slice()));
 let blockCount=cache.blockCount;
 let latestBase:any=null;
 for(const target of pending){
  const prefix=draws.filter(draw=>draw.drawId<=target.drawId);
  const base=buildV4Report(prefix,poolSize,budget,1,options) as any;
  if(!base||!Array.isArray(base.backtest)||base.backtest.length!==1){
   throw new Error("No se pudo generar el ranking base del nuevo concurso #"+target.drawId+".");
  }
  const baseline=compactRow(base.backtest[0]);
  correctedRecent.push(correctRow(baseline,calibration));
  if(correctedRecent.length>RECENT_WINDOW)correctedRecent=correctedRecent.slice(-RECENT_WINDOW);
  baselineRows.push(baseline);
  if(baselineRows.length>TRAINING_WINDOW)baselineRows=baselineRows.slice(-TRAINING_WINDOW);
  blockCount++;
  if(blockCount===BLOCK_SIZE){
   calibration=buildAllCalibrations(baselineRows);
   blockCount=0;
  }
  latestBase=base;
 }
 if(!latestBase)throw new Error("No se detectaron sorteos nuevos para actualizar V5.");
 const fingerprint=await fingerprintDraws(draws);
 return createCache(latestBase,baselineRows,correctedRecent,calibration,blockCount,poolSize,budget,fingerprint,draws.length,sourceSha256);
}
self.onmessage=async(event:MessageEvent<{draws:Draw[];poolSize:number;budget:number;cache?:unknown;sourceSha256?:string}>)=>{
 try{
  const draws=[...event.data.draws].sort((a,b)=>a.drawId-b.drawId);
  const poolSize=event.data.poolSize,budget=event.data.budget,sourceSha256=event.data.sourceSha256??null;
  const cached=event.data.cache;
  let cache:Cache,cacheStatus:"loaded"|"updated"|"initialized";
  if(validCache(cached,poolSize,budget)){
   const cachedIndex=draws.findIndex(draw=>draw.drawId===cached.latestDrawId);
   const prefixMatches=cachedIndex>=0&&cachedIndex+1===cached.datasetCount&&
    await fingerprintDraws(draws.slice(0,cachedIndex+1))===cached.datasetFingerprint;
   if(prefixMatches&&cachedIndex===draws.length-1){
    cache={...cached,sourceSha256};cacheStatus="loaded";
   }else if(prefixMatches){
    cache=await updateCache(draws,cached,poolSize,budget,sourceSha256);cacheStatus="updated";
   }else{
    throw new Error("La caché V5 no coincide con el historial actual. Se canceló la reconstrucción histórica para proteger el navegador.");
   }
  }else{
   throw new Error("No existe una caché V5 compatible. La inicialización histórica debe prepararse fuera del navegador.");
  }
  self.postMessage({type:"success",report:reportFromCache(cache),cache,cacheStatus});
 }catch(error){
  self.postMessage({type:"error",message:error instanceof Error?error.message:"Error al actualizar la ventana V5"});
 }
};