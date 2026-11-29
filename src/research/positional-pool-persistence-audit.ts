import type {PositionalPoolNullComparisonReport,PositionalPoolNullComparisonMetric} from "./positional-pool-null-comparison";
import type {PositionalPoolTemporalSplitReport,PositionalPoolSplitMetricResult} from "./positional-pool-temporal-split";
export type PersistenceAuditStatus="null-deviation-persistent"|"null-deviation-not-persistent"|"not-outside-dual-null"|"insufficient-or-unmatched";
export interface PersistenceAuditRow {
 regimeId:string;position:number;method:string;poolSize:number;metric:PositionalPoolNullComparisonMetric["metric"];
 nullStatus:PositionalPoolNullComparisonMetric["status"];temporalStatus:PositionalPoolSplitMetricResult["status"]| "missing";
 discoveryCorrelation:number|null;validationCorrelation:number|null;correlationDirectionConsistent:boolean|null;
 supportPermutation:number|null;supportCircularShift:number|null;
 persistenceStatus:PersistenceAuditStatus;
}
export interface PersistenceAuditReport {
 method:"dual-null-plus-chronological-persistence-audit-v1";
 matchedGroups:number;totalRows:number;
 counts:Record<PersistenceAuditStatus,number>;
 byMetric:Array<{metric:string;counts:Record<PersistenceAuditStatus,number>}>;
 byMethod:Array<{method:string;counts:Record<PersistenceAuditStatus,number>}>;
 byPosition:Array<{position:number;counts:Record<PersistenceAuditStatus,number>}>;
 byPoolSize:Array<{poolSize:number;counts:Record<PersistenceAuditStatus,number>}>;
 rows:PersistenceAuditRow[];limitations:string[];
}
const statusKeys:PersistenceAuditStatus[]=["null-deviation-persistent","null-deviation-not-persistent","not-outside-dual-null","insufficient-or-unmatched"];
const groupKey=(g:{regimeId:string;position:number;method:string;poolSize:number})=>JSON.stringify([g.regimeId,g.position,g.method,g.poolSize]);
function emptyCounts():Record<PersistenceAuditStatus,number>{return Object.fromEntries(statusKeys.map(s=>[s,0])) as Record<PersistenceAuditStatus,number>;}
function aggregate<T>(rows:PersistenceAuditRow[],key:(r:PersistenceAuditRow)=>T){const map=new Map<T,Record<PersistenceAuditStatus,number>>();for(const r of rows){const k=key(r),c=map.get(k)??emptyCounts();c[r.persistenceStatus]++;map.set(k,c);}return [...map.entries()].map(([value,counts])=>({value,counts}));}
export function auditPositionalPoolPersistence(nulls:PositionalPoolNullComparisonReport,temporal:PositionalPoolTemporalSplitReport):PersistenceAuditReport{
 const tGroups=new Map(temporal.groups.map(g=>[groupKey(g),g]));
 const rows:PersistenceAuditRow[]=[];
 for(const g of nulls.groups){const tg=tGroups.get(groupKey(g));const tMetrics=new Map((tg?.metrics??[]).map(m=>[m.metric,m]));
  for(const m of g.metrics){const tm=tMetrics.get(m.metric);const outside=m.status==="outside-both-reference-envelopes";
   const enough=!!tm&&tm.status!=="insufficient-support"&&tm.discoveryCorrelation!==null&&tm.validationCorrelation!==null;
   const direction=enough?Math.sign(tm!.discoveryCorrelation!)===Math.sign(tm!.validationCorrelation!):null;
   let persistenceStatus:PersistenceAuditStatus;
   if(m.status==="insufficient-or-unmatched"||!tm||!enough)persistenceStatus="insufficient-or-unmatched";
   else if(!outside)persistenceStatus="not-outside-dual-null";
   else if(tm!.status==="same-direction-both-periods"&&direction)persistenceStatus="null-deviation-persistent";
   else persistenceStatus="null-deviation-not-persistent";
   rows.push({regimeId:g.regimeId,position:g.position,method:g.method,poolSize:g.poolSize,metric:m.metric,nullStatus:m.status,temporalStatus:tm?.status??"missing",discoveryCorrelation:tm?.discoveryCorrelation??null,validationCorrelation:tm?.validationCorrelation??null,correlationDirectionConsistent:direction,supportPermutation:m.supportPermutation,supportCircularShift:m.supportCircularShift,persistenceStatus});
  }
 }
 const counts=emptyCounts();for(const r of rows)counts[r.persistenceStatus]++;
 const toSummary=(key:(r:PersistenceAuditRow)=>string|number)=>aggregate(rows,key).map(x=>({[typeof x.value==="number"?"value":"name"]:x.value,counts:x.counts}));
 const byMetric=aggregate(rows,r=>r.metric).map(x=>({metric:String(x.value),counts:x.counts}));
 const byMethod=aggregate(rows,r=>r.method).map(x=>({method:String(x.value),counts:x.counts}));
 const byPosition=aggregate(rows,r=>r.position).map(x=>({position:Number(x.value),counts:x.counts}));
 const byPoolSize=aggregate(rows,r=>r.poolSize).map(x=>({poolSize:Number(x.value),counts:x.counts}));
 return {method:"dual-null-plus-chronological-persistence-audit-v1",matchedGroups:rows.filter(r=>r.persistenceStatus!=="insufficient-or-unmatched").length,totalRows:rows.length,counts,byMetric,byMethod,byPosition,byPoolSize,rows,limitations:[
 "Un caso persistente requiere simultáneamente quedar fuera de ambas envolventes nulas y conservar correlación de al menos 0.30 en la misma dirección en ambas mitades cronológicas; el umbral es descriptivo, no inferencial.",
 "La división temporal reutiliza el mismo historial y no equivale a una muestra externa independiente ni a una prueba prospectiva congelada.",
 "La métrica inclusion-hit-rate relaciona inclusión del dígito dominante con aciertos del pool; ambas variables comparten construcción y su asociación puede contener acoplamiento matemático. No debe interpretarse como ventaja predictiva independiente.",
 "Las 315 combinaciones de régimen, posición, método y tamaño generan observaciones dependientes; no se corrige multiplicidad ni se interpretan los conteos como pruebas confirmatorias.",
 "Este informe clasifica candidatos para investigación. No cambia fórmulas, pools, rankings, pronósticos, pesos, candidatos ni ledger."
 ]};
}
