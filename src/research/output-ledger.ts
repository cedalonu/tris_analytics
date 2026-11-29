/**
 * Immutable, draw-scoped registry for deterministic TRIS method and pool outputs.
 * A snapshot is created using only draws strictly before targetDrawId.
 * Resolution is additive: it never changes the frozen prediction payload.
 */
import {buildPool,digitStats,type Digit,type PoolMethod,type Draw} from "../research-core";

export type MethodId = PoolMethod | "balanced-80-20" | "balanced-70-30";
export const METHOD_IDS:MethodId[]=["frequency","long-absence","short-absence","balanced","recent-frequency","balanced-80-20","balanced-70-30"];
export const METHOD_LABELS:Record<MethodId,string>={
 frequency:"Frecuencia histórica","long-absence":"Ausencia larga","short-absence":"Ausencia corta",
 balanced:"Balanceado base","recent-frequency":"Frecuencia reciente",
 "balanced-80-20":"Balanceado 80/20","balanced-70-30":"Balanceado 70/30"
};
export type PoolId="final"|"p2"|"p3"|"p4"|"p5"|"p6"|"p7";
export interface OutputByPosition {position:1|2|3|4|5;digits:Digit[]}
export interface FrozenOutput {
 id:string;kind:"method"|"pool";methodId?:MethodId;poolId?:PoolId;label:string;
 positions:OutputByPosition[];createdFromDrawId:number;targetDrawId:number;
 poolSize:number;windowSize:number;algorithmVersion:string;
}
export interface DrawSnapshot {
 schema:"tris-output-ledger-v1";targetDrawId:number;createdFromDrawId:number;
 sourceSha256?:string;createdAt:string;outputs:FrozenOutput[];
}
export interface ResolvedOutput {
 outputId:string;targetDrawId:number;winningDigits:Digit[];
 positionHits:number;digitHits:number;positionHitMask:boolean[];
 resolvedAt:string;
}
const isDigit=(n:unknown):n is Digit=>Number.isInteger(n)&&Number(n)>=0&&Number(n)<=9;
function weighted(history:Digit[],size:number,window:number,w:number):Digit[]{
 const recent=history.slice(-window),stats=digitStats(recent),denom=Math.max(1,recent.length);
 return Array.from({length:10},(_,d)=>d as Digit).sort((a,b)=>{
  const score=(d:Digit)=>w*stats[d].rate+(1-w)*stats[d].currentAbsence/denom;
  return score(b)-score(a)||a-b;
 }).slice(0,size);
}
function methodPool(history:Digit[],method:MethodId,size:number,window:number):Digit[]{
 if(method==="balanced-80-20")return weighted(history,size,window,.8);
 if(method==="balanced-70-30")return weighted(history,size,window,.7);
 return buildPool(history,method as PoolMethod,size,window);
}
export function createDrawSnapshot(args:{
 draws:Draw[];targetDrawId:number;poolSize:number;windowSize:number;
 sourceSha256?:string;createdAt?:string;legacyPoolSize?:number;legacyWindowSize?:number;
 /** Exact outputs from the existing legacy pool engine, keyed by Final/Pool2...Pool7. */
 legacyPools?:Partial<Record<PoolId,Digit[][]>>;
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
  outputs.push({id:`method:${methodId}`,kind:"method",methodId,label:METHOD_LABELS[methodId],positions,createdFromDrawId,targetDrawId,poolSize,windowSize,algorithmVersion:"tris-methods-v1"});
 }
 const poolIds:PoolId[]=["final","p2","p3","p4","p5","p6","p7"];
 const labels:Record<PoolId,string>={final:"Final",p2:"Pool2",p3:"Pool3",p4:"Pool4",p5:"Pool5",p6:"Pool6",p7:"Pool7"};
 for(const poolId of poolIds){
  const supplied=args.legacyPools?.[poolId];
  if(!supplied)continue; // Never substitute or fabricate legacy pool logic.
  if(supplied.length!==5||supplied.some(row=>!Array.isArray(row)||row.some(n=>!isDigit(n))))throw new Error("Pool legado inválido: "+poolId);
  const positions=supplied.map((digits,p)=>({position:(p+1) as 1|2|3|4|5,digits:[...digits]}));
  outputs.push({id:`pool:${poolId}`,kind:"pool",poolId,label:labels[poolId],positions,createdFromDrawId,targetDrawId,poolSize:args.legacyPoolSize??poolSize,windowSize:args.legacyWindowSize??windowSize,algorithmVersion:"legacy-pool-engine-v1"});
 }
 return {schema:"tris-output-ledger-v1",targetDrawId,createdFromDrawId,sourceSha256:args.sourceSha256,createdAt:args.createdAt??new Date().toISOString(),outputs};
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
