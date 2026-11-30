/** Phase 43: descriptive prospective performance by exact frozen modality/configuration. */
import type {FrozenForecast,ResolvedForecast} from "./intuition-prospective";
export interface PerformanceGroup {
 key:string; family:string; config:string; position:number|null; mode:string|null; method:string|null; poolSize:number|null; window:number|null;
 forecasts:number; resolved:number; pending:number; candidateHits:number; baselineHits:number;
 candidateRate:number|null; baselineRate:number|null; candidateWilson:{lower:number;upper:number}|null; baselineWilson:{lower:number;upper:number}|null;
 candidateOnlyWins:number; baselineOnlyWins:number; ties:number; pairedDifference:number|null;
}
export interface ProspectivePerformanceReport {
 method:"prospective-performance-by-config-v1";
 summary:{forecastRecords:number;resolvedRecords:number;pendingRecords:number;groups:number;groupsWithEvidence:number;duplicateForecastIds:number;duplicateOrMismatchedResolutions:number};
 groups:PerformanceGroup[];
 characterization:{method:"tris-ict-positional-density-v1";idealPercent:100;summary:{completeProposals:number;pendingProposals:number;resolvedPositionForecasts:number;pendingPositionForecasts:number;exactReconstructions:number;exactReconstructionRate:number|null;expectedRandomExactReconstructions:number;exactReconstructionLift:number|null;expectedRandomICTPercent:number|null;meanCandidateSpaceSize:number|null;minimumCandidateSpaceSize:number|null;maximumCandidateSpaceSize:number|null;positions:{position:number;hits:number;opportunities:number;candidateSlots:number;rate:number|null;expectedRandomRate:number|null}[]};byContest:{targetDrawId:number;hitsByProposal:number[];exactReconstructions:number;expectedRandomExactReconstructions:number;candidateSpaceSizes:number[]}[]};
 limitations:string[];
}
function wilson(hits:number,n:number):{lower:number;upper:number}|null {
 if(n===0)return null; const z=1.959963984540054,p=hits/n,z2=z*z,den=1+z2/n,center=(p+z2/(2*n))/den,half=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/den;
 return {lower:Math.max(0,center-half),upper:Math.min(1,center+half)};
}
function numeric(config:Record<string,unknown>,key:string):number|null {const v=config[key];return typeof v==="number"&&Number.isFinite(v)?v:null;}
export function buildProspectivePerformanceReport(forecasts:FrozenForecast[],resolutions:ResolvedForecast[]):ProspectivePerformanceReport {
 const ids=new Set<string>(),duplicateIds=new Set<string>(); for(const f of forecasts){if(ids.has(f.forecastId))duplicateIds.add(f.forecastId);ids.add(f.forecastId);}
 const byId=new Map<string,FrozenForecast>(); for(const f of forecasts)if(!byId.has(f.forecastId))byId.set(f.forecastId,f); const uniqueForecasts=[...byId.values()];
 const resolved=new Map<string,ResolvedForecast>();let invalidResolutions=0;
 for(const r of resolutions){const f=byId.get(r.forecastId);if(!f||f.targetDrawId!==r.targetDrawId||resolved.has(r.forecastId)){invalidResolutions++;continue;}resolved.set(r.forecastId,r);}
 const grouped=new Map<string,{forecast:FrozenForecast;resolved:ResolvedForecast}[]>();
 for(const f of uniqueForecasts){const key=f.family+"|"+f.frozenConfig;const list=grouped.get(key)??[];const r=resolved.get(f.forecastId);list.push({forecast:f,resolved:r as ResolvedForecast});grouped.set(key,list);}
 const groups:PerformanceGroup[]=[];
 for(const [key,items] of grouped){
  const first=items[0].forecast;let config:Record<string,unknown>={};try{const parsed=JSON.parse(first.frozenConfig);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))config=parsed;}catch{}
  const valid=items.filter(x=>x.resolved&&x.resolved.forecastId===x.forecast.forecastId),n=valid.length,ch=valid.filter(x=>x.resolved.candidateHit).length,bh=valid.filter(x=>x.resolved.baselineHit).length,cw=valid.filter(x=>x.resolved.candidateHit&&!x.resolved.baselineHit).length,bw=valid.filter(x=>!x.resolved.candidateHit&&x.resolved.baselineHit).length,ties=n-cw-bw;
  groups.push({key,family:first.family,config:first.frozenConfig,position:numeric(config,"position"),mode:typeof config.mode==="string"?config.mode:null,method:typeof config.method==="string"?config.method:null,poolSize:numeric(config,"poolSize"),window:numeric(config,"window"),forecasts:items.length,resolved:n,pending:items.length-n,candidateHits:ch,baselineHits:bh,candidateRate:n?ch/n:null,baselineRate:n?bh/n:null,candidateWilson:wilson(ch,n),baselineWilson:wilson(bh,n),candidateOnlyWins:cw,baselineOnlyWins:bw,ties,pairedDifference:n?(cw-bw)/n:null});
 }
 groups.sort((a,b)=>a.family.localeCompare(b.family)||a.key.localeCompare(b.key));
 // Build complete five-position proposals only. Each source forecast represents one position;
 // never infer five-position density from aggregate rates or from a partial position cohort.
 type PositionEntry={forecast:FrozenForecast;resolution:ResolvedForecast|null;position:number};
 const cohorts=new Map<string,PositionEntry[]>();
 for(const f of uniqueForecasts){
  let config:Record<string,unknown>;
  try{const parsed=JSON.parse(f.frozenConfig);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))continue;config=parsed;}
  catch{continue;}
  const position=config.position;
  if(!Number.isInteger(position)||Number(position)<0||Number(position)>4)continue;
  delete config.position;
  const cohortKey=[f.targetDrawId,f.family,JSON.stringify(config)].join("|");
  const list=cohorts.get(cohortKey)??[];
  list.push({forecast:f,resolution:resolved.get(f.forecastId)??null,position:Number(position)});
  cohorts.set(cohortKey,list);
 }
 const byContest=new Map<number,number[]>();
 const exactByContest=new Map<number,number>();
 const expectedExactByContest=new Map<number,number>();
 const candidateSpacesByContest=new Map<number,number[]>();
 const positionHits=Array(5).fill(0),positionSlots=Array(5).fill(0);
 let completeProposals=0,pendingProposals=0,resolvedPositionForecasts=0,pendingPositionForecasts=0,exactReconstructions=0,expectedRandomExactReconstructions=0,expectedRandomPositionHits=0;\n const candidateSpaceSizes:number[]=[];
 for(const entries of cohorts.values()){
  const positions=Array.from({length:5},(_,p)=>entries.filter(x=>x.position===p));
  const complete=positions.every(items=>items.length===1);
  if(!complete){
   pendingProposals++;
   for(const items of positions){if(items.length!==1||!items[0].resolution)pendingPositionForecasts++;else resolvedPositionForecasts++;}
   continue;
  }
  const ordered=positions.map(items=>items[0]);
  const unresolved=ordered.filter(x=>!x.resolution);
  if(unresolved.length){pendingProposals++;pendingPositionForecasts+=unresolved.length;resolvedPositionForecasts+=5-unresolved.length;continue;}
  const positionResults=ordered.map(x=>x.resolution!.candidateHit);
  const candidateSizes=ordered.map(x=>new Set(x.forecast.prediction).size);
  const randomPositionRates=candidateSizes.map(size=>size/10);
  const randomExactProbability=randomPositionRates.reduce((product,rate)=>product*rate,1);
  const candidateSpace=candidateSizes.reduce((product,size)=>product*size,1);
  const hits=positionResults.reduce((sum,hit)=>sum+(hit?1:0),0);
  positionResults.forEach((hit,position)=>{if(hit)positionHits[position]++;positionSlots[position]+=candidateSizes[position];});
  expectedRandomPositionHits+=randomPositionRates.reduce((sum,rate)=>sum+rate,0);
  expectedRandomExactReconstructions+=randomExactProbability;
  candidateSpaceSizes.push(candidateSpace);
  const drawId=ordered[0].forecast.targetDrawId;
  const list=byContest.get(drawId)??[];
  list.push(hits);byContest.set(drawId,list);
  if(hits===5){exactReconstructions++;exactByContest.set(drawId,(exactByContest.get(drawId)??0)+1);}\n  expectedExactByContest.set(drawId,(expectedExactByContest.get(drawId)??0)+randomExactProbability);\n  const spaces=candidateSpacesByContest.get(drawId)??[];spaces.push(candidateSpace);candidateSpacesByContest.set(drawId,spaces);
  completeProposals++;resolvedPositionForecasts+=5;
 }
 const characterization={method:"tris-ict-positional-density-v1" as const,idealPercent:100 as const,summary:{completeProposals,pendingProposals,resolvedPositionForecasts,pendingPositionForecasts,exactReconstructions,exactReconstructionRate:completeProposals?exactReconstructions/completeProposals:null,expectedRandomExactReconstructions,exactReconstructionLift:expectedRandomExactReconstructions>0?exactReconstructions/expectedRandomExactReconstructions:null,expectedRandomICTPercent:completeProposals?expectedRandomPositionHits/(5*completeProposals)*100:null,meanCandidateSpaceSize:candidateSpaceSizes.length?candidateSpaceSizes.reduce((a,b)=>a+b,0)/candidateSpaceSizes.length:null,minimumCandidateSpaceSize:candidateSpaceSizes.length?Math.min(...candidateSpaceSizes):null,maximumCandidateSpaceSize:candidateSpaceSizes.length?Math.max(...candidateSpaceSizes):null,positions:positionHits.map((hits,i)=>({position:i+1,hits,opportunities:completeProposals,candidateSlots:positionSlots[i],rate:completeProposals?hits/completeProposals:null,expectedRandomRate:completeProposals?positionSlots[i]/(10*completeProposals):null}))},byContest:[...byContest.entries()].sort((a,b)=>a[0]-b[0]).map(([targetDrawId,hitsByProposal])=>({targetDrawId,hitsByProposal,exactReconstructions:exactByContest.get(targetDrawId)??0,expectedRandomExactReconstructions:expectedExactByContest.get(targetDrawId)??0,candidateSpaceSizes:candidateSpacesByContest.get(targetDrawId)??[]}))};
 const resolvedRecords=groups.reduce((s,g)=>s+g.resolved,0),forecastRecords=uniqueForecasts.length;
 return {method:"prospective-performance-by-config-v1",summary:{forecastRecords,resolvedRecords,pendingRecords:Math.max(0,forecastRecords-resolvedRecords),groups:groups.length,groupsWithEvidence:groups.filter(g=>g.resolved>0).length,duplicateForecastIds:duplicateIds.size,duplicateOrMismatchedResolutions:invalidResolutions},groups,characterization,limitations:["Cada grupo conserva la familia y la configuración congelada exactas; no se mezclan posiciones, modalidades, tamaños de pool ni ventanas diferentes.","Las tasas e intervalos de Wilson son descriptivos y no corrigen selección múltiple ni dependencia temporal entre sorteos.","La diferencia pareada compara los mismos pronósticos resueltos; no demuestra predictibilidad ni ventaja futura.","Los pronósticos pendientes se conservan en el denominador de cobertura, pero no en tasas de acierto.","Los registros duplicados de pronóstico se señalan; para el cálculo se conserva una sola resolución por ID y se evita duplicar la fila dentro del grupo. La auditoría de integridad debe revisarse por separado."]};
}
