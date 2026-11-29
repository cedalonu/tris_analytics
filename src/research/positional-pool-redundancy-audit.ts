import type {PersistenceAuditReport,PersistenceAuditRow} from "./positional-pool-persistence-audit";

export type SignalRelation = "near-duplicate" | "inverse-complement";
export interface PersistentSignalPair {
  regimeId:string;position:number;metric:"dominant-share-inclusion";
  relation:SignalRelation;
  left:{method:string;poolSize:number;discoveryCorrelation:number;validationCorrelation:number};
  right:{method:string;poolSize:number;discoveryCorrelation:number;validationCorrelation:number};
  cosineSimilarity:number;vectorError:number;
}
export interface RedundancyAuditReport {
  method:"persistent-signal-redundancy-audit-v1";
  sourcePersistentCases:number;
  eligibleCases:number;
  thresholds:{minimumAbsoluteCosine:number;maximumVectorError:number};
  counts:{nearDuplicate:number;inverseComplement:number;unpaired:number};
  byMethodPair:Array<{methods:string;nearDuplicate:number;inverseComplement:number}>;
  byPosition:Array<{position:number;nearDuplicate:number;inverseComplement:number}>;
  byPoolPair:Array<{poolSizes:string;nearDuplicate:number;inverseComplement:number}>;
  pairs:PersistentSignalPair[];
  limitations:string[];
}
const round=(n:number)=>Number(n.toFixed(6));
const key=(r:PersistenceAuditRow)=>JSON.stringify([r.regimeId,r.position,r.metric]);
export function auditPersistentSignalRedundancy(persistence:PersistenceAuditReport):RedundancyAuditReport{
 const eligible=persistence.rows.filter((r):r is PersistenceAuditRow & {discoveryCorrelation:number;validationCorrelation:number} =>
  r.persistenceStatus==="null-deviation-persistent"&&r.metric==="dominant-share-inclusion"&&r.discoveryCorrelation!==null&&r.validationCorrelation!==null);
 const groups=new Map<string,typeof eligible>();
 for(const row of eligible){const k=key(row),items=groups.get(k)??[];items.push(row);groups.set(k,items);}
 const pairs:PersistentSignalPair[]=[];\n const pairedRows=new Set<PersistenceAuditRow>();
 for(const rows of groups.values())for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const a=rows[i],b=rows[j],x=[a.discoveryCorrelation,a.validationCorrelation],y=[b.discoveryCorrelation,b.validationCorrelation];
  const dot=x[0]*y[0]+x[1]*y[1],nx=Math.hypot(...x),ny=Math.hypot(...y);
  if(nx===0||ny===0)continue;
  const cosine=dot/(nx*ny),sameError=Math.sqrt(((x[0]-y[0])**2+(x[1]-y[1])**2)/2),inverseError=Math.sqrt(((x[0]+y[0])**2+(x[1]+y[1])**2)/2);
  let relation:SignalRelation|undefined,vectorError:number;
  if(cosine>=0.995&&sameError<=0.05){relation="near-duplicate";vectorError=sameError;}
  else if(cosine<=-0.995&&inverseError<=0.05){relation="inverse-complement";vectorError=inverseError;}
  else continue;
  pairedRows.add(a);pairedRows.add(b);\n  pairs.push({regimeId:a.regimeId,position:a.position,metric:"dominant-share-inclusion",relation,
   left:{method:a.method,poolSize:a.poolSize,discoveryCorrelation:round(x[0]),validationCorrelation:round(x[1])},
   right:{method:b.method,poolSize:b.poolSize,discoveryCorrelation:round(y[0]),validationCorrelation:round(y[1])},
   cosineSimilarity:round(cosine),vectorError:round(vectorError)});
 }
 const count=(relation:SignalRelation)=>pairs.filter(p=>p.relation===relation).length;
 const grouped=(values:string[],relation:SignalRelation)=>values.map(value=>({value,count:pairs.filter(p=>p.relation===relation&&value).length}));
 const methodMap=new Map<string,{nearDuplicate:number;inverseComplement:number}>(),positionMap=new Map<number,{nearDuplicate:number;inverseComplement:number}>(),poolMap=new Map<string,{nearDuplicate:number;inverseComplement:number}>();
 for(const p of pairs){
  const methods=[p.left.method,p.right.method].sort().join(" ↔ "),sizes=[p.left.poolSize,p.right.poolSize].sort((a,b)=>a-b).join(" ↔ ");
  const m=methodMap.get(methods)??{nearDuplicate:0,inverseComplement:0};m[p.relation==="near-duplicate"?"nearDuplicate":"inverseComplement"]++;methodMap.set(methods,m);
  const q=positionMap.get(p.position)??{nearDuplicate:0,inverseComplement:0};q[p.relation==="near-duplicate"?"nearDuplicate":"inverseComplement"]++;positionMap.set(p.position,q);
  const s=poolMap.get(sizes)??{nearDuplicate:0,inverseComplement:0};s[p.relation==="near-duplicate"?"nearDuplicate":"inverseComplement"]++;poolMap.set(sizes,s);
 }
 return {method:"persistent-signal-redundancy-audit-v1",sourcePersistentCases:persistence.counts["null-deviation-persistent"],eligibleCases:eligible.length,
  thresholds:{minimumAbsoluteCosine:0.995,maximumVectorError:0.05},
  counts:{nearDuplicate:count("near-duplicate"),inverseComplement:count("inverse-complement"),unpaired:Math.max(0,eligible.length-pairedRows.size)},
  byMethodPair:[...methodMap.entries()].map(([methods,c])=>({methods,...c})).sort((a,b)=>(b.inverseComplement+b.nearDuplicate)-(a.inverseComplement+a.nearDuplicate)),
  byPosition:[...positionMap.entries()].sort((a,b)=>a[0]-b[0]).map(([position,c])=>({position,...c})),
  byPoolPair:[...poolMap.entries()].map(([poolSizes,c])=>({poolSizes,...c})).sort((a,b)=>(b.inverseComplement+b.nearDuplicate)-(a.inverseComplement+a.nearDuplicate)),
  pairs,
  limitations:[
   "La comparación usa únicamente dominant-share-inclusion para evitar convertir inclusion-hit-rate, potencialmente acoplada matemáticamente, en evidencia de diversidad independiente.",
   "Las parejas comparan vectores de correlación discovery/validation dentro del mismo régimen, posición y métrica; no comparan directamente las listas de dígitos ni demuestran igualdad de predicciones.",
   "Near-duplicate e inverse-complement son etiquetas descriptivas con coseno absoluto mínimo 0.995 y error vectorial máximo 0.05; no son pruebas estadísticas ni implican ventaja predictiva.",
   "Los pares no son independientes: una misma fila puede participar en varias parejas y los regímenes/posiciones reutilizan bloques históricos.",
   "La auditoría no modifica métodos, pools, rankings, pronósticos ni el ledger. Toda posible consolidación requiere prueba prospectiva independiente."
  ]};
}
