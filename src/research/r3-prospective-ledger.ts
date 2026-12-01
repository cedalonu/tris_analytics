/**
 * Frozen prospective comparison for the three R3 candidates selected in the
 * historical motor ablation. This module never tunes or mutates frozen records.
 */
import {createHash} from "node:crypto";
import type {Draw,Digit} from "../research-core";
import {buildR3MotorProposal} from "./r3-motor-generator";

export const R3_PROSPECTIVE_CONFIGS = [
 {id:"v3-consensus-equilibrium",label:"V3 · Consenso + Equilibrio",kind:"v3"},
 {id:"motor-m1-m2-w100",label:"Motor puro · M1 + M2 · ventana 100",kind:"motor",motors:["M1","M2"],window:100},
 {id:"motor-m3-w200",label:"Motor puro · M3 · ventana 200",kind:"motor",motors:["M3"],window:200}
] as const;
export type R3ProspectiveConfigId=typeof R3_PROSPECTIVE_CONFIGS[number]["id"];
export interface FrozenR3Forecast {
 schemaVersion:1; forecastId:string; configId:R3ProspectiveConfigId; configLabel:string;
 targetDrawId:number; generatedAt:string; historyThroughDrawId:number;
 historySha256:string; sourceSha256:string; position:3; poolSize:3; budget:5;
 prediction:Digit[]; algorithmVersion:"r3-motor-generator-v1";
}
export interface ResolvedR3Forecast extends FrozenR3Forecast {
 resolvedAt:string; actualDigit:Digit; actualDrawDate?:string; hit:boolean;
}
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
export function r3HistorySha256(draws:Draw[]):string {
 return sha(draws.map(d=>d.drawId+"|"+d.digits.join("")+"|"+(d.date??"")).join("\n")+"\n");
}
function validateHistory(draws:Draw[]):void {
 if(draws.length<150)throw new Error("R3 prospectivo requiere al menos 150 sorteos previos.");
 for(let i=0;i<draws.length;i++){
  const d=draws[i];
  if(i&&d.drawId!==draws[i-1].drawId+1)throw new Error("Historial R3 debe ser consecutivo y cronológico.");
  if(d.digits.length!==5||d.digits.some(x=>!Number.isInteger(x)||x<0||x>9))throw new Error("Historial R3 contiene dígitos inválidos.");
 }
}
export function freezeR3Forecasts(draws:Draw[],targetDrawId:number,sourceSha256:string,generatedAt=new Date().toISOString()):FrozenR3Forecast[] {
 validateHistory(draws);
 if(targetDrawId!==draws.at(-1)!.drawId+1)throw new Error("El objetivo debe ser el concurso siguiente al historial disponible.");
 if(!/^[a-f0-9]{64}$/i.test(sourceSha256))throw new Error("SHA-256 de fuente inválido.");
 if(!Number.isFinite(Date.parse(generatedAt)))throw new Error("generatedAt inválido.");
 const history=draws.map(d=>d.digits[2]),historySha=r3HistorySha256(draws),through=draws.at(-1)!.drawId;
 return R3_PROSPECTIVE_CONFIGS.map(config=>{
  const proposal=config.kind==="v3"
   ?buildR3MotorProposal(history,2,3,{motorWeight:0,strategyWeight:1})
   :buildR3MotorProposal(history,2,3,{motorWeight:1,strategyWeight:0,motors:[...config.motors],motorWindow:config.window});
  const prediction=proposal.digits;
  if(prediction.length!==5||new Set(prediction).size!==5||prediction.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("La configuración "+config.id+" no generó cinco dígitos distintos.");
  const forecastId=sha([config.id,targetDrawId,generatedAt,historySha,sourceSha256,prediction.join("")].join("|"));
  return {schemaVersion:1,forecastId,configId:config.id,configLabel:config.label,targetDrawId,generatedAt,historyThroughDrawId:through,historySha256:historySha,sourceSha256,position:3 as const,poolSize:3 as const,budget:5 as const,prediction:[...prediction],algorithmVersion:"r3-motor-generator-v1" as const};
 });
}
export function resolveR3Forecast(forecast:FrozenR3Forecast,actualDraw:Draw,priorHistory:Draw[],resolvedAt=new Date().toISOString()):ResolvedR3Forecast {
 validateHistory(priorHistory);
 if(actualDraw.drawId!==forecast.targetDrawId||actualDraw.digits.length!==5)throw new Error("El resultado oficial no corresponde al concurso objetivo.");
 if(priorHistory.at(-1)!.drawId!==forecast.historyThroughDrawId||r3HistorySha256(priorHistory)!==forecast.historySha256)throw new Error("El historial previo no coincide con la huella congelada.");
 if(priorHistory.at(-1)!.drawId+1!==forecast.targetDrawId)throw new Error("El objetivo ya no es el siguiente al historial congelado.");
 if(actualDraw.digits.some(x=>!Number.isInteger(x)||x<0||x>9))throw new Error("Resultado oficial R3 inválido.");
 if(!Number.isFinite(Date.parse(resolvedAt))||Date.parse(resolvedAt)<Date.parse(forecast.generatedAt))throw new Error("resolvedAt inválido o anterior al pronóstico.");
 const actualDigit=actualDraw.digits[2];
 return {...forecast,prediction:[...forecast.prediction],resolvedAt,actualDigit,actualDrawDate:actualDraw.date,hit:forecast.prediction.includes(actualDigit)};
}
export function summarizeR3Prospective(forecasts:FrozenR3Forecast[],resolutions:ResolvedR3Forecast[]) {
 const byId=new Map(forecasts.map(f=>[f.forecastId,f]));
 const resolvedIds=new Set<string>();
 for(const r of resolutions){
  const f=byId.get(r.forecastId);
  if(!f)throw new Error("Resolución R3 huérfana.");
  const immutableKeys:(keyof FrozenR3Forecast)[]=["schemaVersion","forecastId","configId","configLabel","targetDrawId","generatedAt","historyThroughDrawId","historySha256","sourceSha256","position","poolSize","budget","algorithmVersion"];
  if(immutableKeys.some(key=>JSON.stringify(f[key])!==JSON.stringify(r[key]))||f.prediction.join("")!==r.prediction.join(""))
   throw new Error("Resolución R3 altera el pronóstico congelado.");
  if(!Number.isInteger(r.actualDigit)||r.actualDigit<0||r.actualDigit>9||r.hit!==r.prediction.includes(r.actualDigit))
   throw new Error("Resultado R3 o indicador de acierto inconsistente.");
  if(Date.parse(r.resolvedAt)<Date.parse(r.generatedAt)||!Number.isFinite(Date.parse(r.resolvedAt)))
   throw new Error("Marca temporal de resolución R3 inválida.");
  if(resolvedIds.has(r.forecastId))throw new Error("Resolución R3 duplicada.");
  resolvedIds.add(r.forecastId);
 }
 return R3_PROSPECTIVE_CONFIGS.map(config=>{
  const rows=forecasts.filter(f=>f.configId===config.id),done=rows.filter(f=>resolvedIds.has(f.forecastId));
  const hits=done.filter(f=>resolutions.find(r=>r.forecastId===f.forecastId)?.hit).length;
  return {configId:config.id,label:config.label,forecasted:rows.length,resolved:done.length,pending:rows.length-done.length,hits,cp5:done.length?hits/done.length*100:0};
 });
}
