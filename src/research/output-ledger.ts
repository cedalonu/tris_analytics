/**
 * Immutable, draw-scoped registry for deterministic TRIS method and legacy-pool outputs.
 * A snapshot is created using only draws strictly before targetDrawId.
 * Resolution is additive: it never changes the frozen prediction payload.
 */
import {buildResearchPool,RESEARCH_POOL_METHODS,type Digit,type Draw,type ResearchPoolMethod} from "../research-core";

export type MethodId=ResearchPoolMethod;
/** Backward-compatible alias for existing research runners. */
export type NewPoolId=MethodId;
export const METHOD_IDS:MethodId[]=RESEARCH_POOL_METHODS;
export const METHOD_LABELS:Record<MethodId,string>={
 frequency:"Frecuencia histórica","long-absence":"Ausencia larga","short-absence":"Ausencia corta",
 balanced:"Estabilidad estructural","recent-frequency":"Impulso reciente",
 "balanced-80-20":"Vencimiento de ciclo","balanced-70-30":"Regularidad de ciclo"
};
/** Backward-compatible aliases; these seven identifiers are methods, not legacy pools. */
export const NEW_POOL_IDS=METHOD_IDS;
export const NEW_POOL_LABELS=METHOD_LABELS;
export type LegacyPoolId="final"|"p2"|"p3"|"p4"|"p5"|"p6"|"p7";
/** Includes method IDs only for reading immutable v1 snapshots written before the schema split. */
export type PoolId=LegacyPoolId|MethodId;
export interface OutputByPosition {position:1|2|3|4|5;digits:Digit[]}
interface FrozenOutputBase {
 label:string;positions:OutputByPosition[];createdFromDrawId:number;targetDrawId:number;
 poolSize:number;windowSize:number;algorithmVersion:string;
}
/**
 * v1 snapshots represented all outputs as pools. v2 distinguishes the seven
 * method-generated pools from the seven pre-existing legacy pools.
 */
export type FrozenOutput =
 | (FrozenOutputBase & {id:string;kind:"method";methodId:MethodId;poolId?:never})
 | (FrozenOutputBase & {id:string;kind:"pool";poolId:PoolId;methodId?:never});
export interface DrawSnapshot {
 schema:"tris-output-ledger-v1"|"tris-output-ledger-v2";targetDrawId:number;createdFromDrawId:number;
 sourceSha256?:string;createdAt:string;outputs:FrozenOutput[];
}
export interface ResolvedOutput {
 outputId:string;targetDrawId:number;winningDigits:Digit[];
 positionHits:number;digitHits:number;positionHitMask:boolean[];
 resolvedAt:string;
}
const isDigit=(n:unknown):n is Digit=>Number.isInteger(n)&&Number(n)>=0&&Number(n)<=9;
function methodPool(history:Digit[],method:MethodId,size:number,window:number):Digit[]{
 return buildResearchPool(history,method,size,window);
}
export function createDrawSnapshot(args:{
 draws:Draw[];targetDrawId:number;poolSize:number;windowSize:number;
 sourceSha256?:string;createdAt?:string;legacyPoolSize?:number;legacyWindowSize?:number;
 /** Exact outputs from the existing legacy pool engine, keyed by Final/Pool2...Pool7. */
 legacyPools?:Partial<Record<LegacyPoolId,Digit[][]>>;
}):DrawSnapshot{
 const {draws,targetDrawId,poolSize,windowSize}=args;
 if(!Number.isInteger(targetDrawId)||targetDrawId<1)throw new Error("targetDrawId inválido");
 if(!Number.isInteger(poolSize)||poolSize<1||poolSize>10)throw new Error("poolSize debe estar entre 1 y 10");
 if(!Number.isInteger(windowSize)||windowSize<1)throw new Error("windowSize inválido");
 const prior=[...draws].filter(d=>d.drawId<targetDrawId).sort((a,b)=>a.drawId-b.drawId);
 if(!prior.length)throw new Error("No existe histórico anterior al sorteo objetivo");
 if(prior.some(d=>d.digits.length!==5||d.digits.some(n=>!isDigit(n))))throw new Error("Histórico previo contiene sorteos inválidos");
 const createdFromDrawId=prior[prior.length-1].drawId;
 const outputs:FrozenOutput[]=[];
 for(const methodId of METHOD_IDS){
  const positions=Array.from({length:5},(_,p)=>({position:(p+1) as 1|2|3|4|5,digits:methodPool(prior.map(d=>d.digits[p]),methodId,poolSize,windowSize)}));
  outputs.push({id:`method:${methodId}`,kind:"method",methodId,label:METHOD_LABELS[methodId],positions,createdFromDrawId,targetDrawId,poolSize,windowSize,algorithmVersion:"tris-positional-methods-v2"});
 }
 const poolIds:LegacyPoolId[]=["final","p2","p3","p4","p5","p6","p7"];
 const labels:Record<LegacyPoolId,string>={final:"Final",p2:"Pool2",p3:"Pool3",p4:"Pool4",p5:"Pool5",p6:"Pool6",p7:"Pool7"};
 for(const poolId of poolIds){
  const supplied=args.legacyPools?.[poolId];
  if(!supplied)continue; // Never substitute or fabricate legacy pool logic.
  if(supplied.length!==5||supplied.some(row=>!Array.isArray(row)||row.some(n=>!isDigit(n))))throw new Error("Pool legado inválido: "+poolId);
  const positions=supplied.map((digits,p)=>({position:(p+1) as 1|2|3|4|5,digits:[...digits]}));
  outputs.push({id:`pool:${poolId}`,kind:"pool",poolId,label:labels[poolId],positions,createdFromDrawId,targetDrawId,poolSize:args.legacyPoolSize??poolSize,windowSize:args.legacyWindowSize??windowSize,algorithmVersion:"legacy-pool-engine-v1"});
 }
 return {schema:"tris-output-ledger-v2",targetDrawId,createdFromDrawId,sourceSha256:args.sourceSha256,createdAt:args.createdAt??new Date().toISOString(),outputs};
}
/** Resolves a frozen output without mutating it. A digit hit is counted once per position. */
export function resolveFrozenOutput(output:FrozenOutput,winningDigits:number[],resolvedAt=new Date().toISOString()):ResolvedOutput{
 if(winningDigits.length!==5||winningDigits.some(n=>!isDigit(n)))throw new Error("Resultado oficial debe contener cinco dígitos 0-9");
 const mask=output.positions.map(p=>p.digits.includes(winningDigits[p.position-1] as Digit));
 return {outputId:output.id,targetDrawId:output.targetDrawId,winningDigits:[...winningDigits] as Digit[],positionHits:mask.filter(Boolean).length,digitHits:output.positions.reduce((sum,p)=>sum+p.digits.filter(d=>d===winningDigits[p.position-1]).length,0),positionHitMask:mask,resolvedAt};
}
/** Stable comparison helper: resolved results are joined by output identity, never blended. */
export function resolveSnapshot(snapshot:DrawSnapshot,winningDigits:number[],resolvedAt?:string):ResolvedOutput[]{
 return snapshot.outputs.map(output=>resolveFrozenOutput(output,winningDigits,resolvedAt));
}
