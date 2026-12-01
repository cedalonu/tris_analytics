#!/usr/bin/env tsx
/** Append-only prospective R3 cycle. Run against the validated canonical CSV after each source refresh. */
import {readFile,appendFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,basename} from "node:path";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {freezeR3Forecasts,resolveR3Forecast,summarizeR3Prospective,type FrozenR3Forecast,type ResolvedR3Forecast} from "../src/research/r3-prospective-ledger";
const input=process.argv[2]??"data/canonical/Tris.csv",dir=resolve(process.argv[3]??"data/r3-motor-prospective");
const csv=await readFile(resolve(input),"utf8"),dataset=importTrisCsv(csv);
if(dataset.validation.errors.length)throw new Error("CSV inválido: "+dataset.validation.errors.slice(0,10).join("; "));
const gaps=dataset.validation.warnings.filter(x=>x.startsWith("draw gap "));
if(gaps.length)throw new Error("Se detiene por concursos faltantes: "+gaps.slice(0,10).join("; "));
const draws=dataset.validation.valid;if(draws.length<150)throw new Error("Se requieren al menos 150 sorteos válidos.");
await mkdir(dir,{recursive:true});
const readJsonl=async<T>(name:string):Promise<T[]>=>{try{return(await readFile(resolve(dir,name),"utf8")).split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x) as T);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return[];throw e;}};
const forecasts=await readJsonl<FrozenR3Forecast>("forecasts.jsonl"),results=await readJsonl<ResolvedR3Forecast>("results.jsonl");
const byId=new Map(forecasts.map(f=>[f.forecastId,f])),resolvedIds=new Set(results.map(r=>r.forecastId));
if(byId.size!==forecasts.length||resolvedIds.size!==results.length)throw new Error("Ledger R3 contiene identificadores duplicados.");
const drawById=new Map(draws.map(d=>[d.drawId,d])),stamp=new Date().toISOString(),newResults:ResolvedR3Forecast[]=[];
for(const f of forecasts){if(resolvedIds.has(f.forecastId))continue;const actual=drawById.get(f.targetDrawId);if(!actual)continue;
 const prior=draws.filter(d=>d.drawId<f.targetDrawId);newResults.push(resolveR3Forecast(f,actual,prior,stamp));}
if(newResults.length)await appendFile(resolve(dir,"results.jsonl"),newResults.map(x=>JSON.stringify(x)).join("\n")+"\n","utf8");
const latest=draws.at(-1)!,target=latest.drawId+1,existingTarget=new Set(forecasts.filter(f=>f.targetDrawId===target).map(f=>f.configId));
if(forecasts.some(f=>f.targetDrawId>target))throw new Error("El ledger contiene un objetivo futuro fuera de secuencia.");
const sha=createHash("sha256").update(csv,"utf8").digest("hex");
const newForecasts=existingTarget.size===3?[]:freezeR3Forecasts(draws,target,sha,stamp).filter(f=>!existingTarget.has(f.configId));
if(newForecasts.length)await appendFile(resolve(dir,"forecasts.jsonl"),newForecasts.map(x=>JSON.stringify(x)).join("\n")+"\n","utf8");
const allForecasts=[...forecasts,...newForecasts],allResults=[...results,...newResults],summary=summarizeR3Prospective(allForecasts,allResults);
const details=summary.map(s=>{const rows=allResults.filter(r=>r.configId===s.configId);return {...s,pairedWins:0,pairedLosses:0,pairedTies:0,rows};});
const paired=summary.slice(1).map(s=>{const candidate=allResults.filter(r=>r.configId===s.configId),base=new Map(allResults.filter(r=>r.configId==="v3-consensus-equilibrium").map(r=>[r.targetDrawId,r.hit]));let wins=0,losses=0,ties=0;for(const r of candidate){const b=base.get(r.targetDrawId);if(b===undefined)continue;if(r.hit&&!b)wins++;else if(!r.hit&&b)losses++;else ties++;}return {configId:s.configId,wins,losses,ties,pairedDraws:wins+losses+ties,differencePp:(wins-losses)/(wins+losses+ties||1)*100};});
const resolvedDraws=new Set(allResults.filter(r=>r.configId==="v3-consensus-equilibrium").map(r=>r.targetDrawId)).size;
const report=["# R3 · Validación prospectiva congelada","",`- Fuente: ${basename(input)}`,`- SHA-256 del CSV de esta ejecución: ${sha}`,`- Histórico validado: ${draws.length} sorteos · corte ${latest.drawId}`,`- Objetivo siguiente: ${target}`,`- Nuevos pronósticos congelados: ${newForecasts.length}`,`- Nuevas resoluciones: ${newResults.length}`,`- Sorteos prospectivos resueltos comunes: ${resolvedDraws}`,"","## Comparación CP@5","", "| Configuración | Pronosticados | Resueltos | Pendientes | Aciertos | CP@5 |","|---|---:|---:|---:|---:|---:|",...summary.map(s=>`| ${s.label} | ${s.forecasted} | ${s.resolved} | ${s.pending} | ${s.hits} | ${s.resolved?s.cp5.toFixed(2)+"%":"n/d"} |`),"","## Comparación pareada contra V3","", "| Configuración | Gana | Pierde | Empata | Pares | Diferencia |","|---|---:|---:|---:|---:|---:|",...paired.map(p=>`| ${p.configId} | ${p.wins} | ${p.losses} | ${p.ties} | ${p.pairedDraws} | ${p.differencePp.toFixed(2)} pp |`),"","## Reglas de interpretación","", "- CP@5 = aciertos R3 / sorteos resueltos; cada propuesta contiene exactamente cinco dígitos distintos.", "- Las predicciones se congelan antes del resultado y se resuelven solo contra el CONCURSO exacto.", "- El histórico anterior se verifica por SHA-256 al resolver; las predicciones nunca se recalculan retroactivamente.", "- Las tres configuraciones permanecen fijas; no hay ajuste de pesos, ventanas ni selección según nuevos resultados.", "- No evaluar superioridad antes de 100 sorteos prospectivos comunes; aun entonces exigir intervalos pareados y estabilidad por bloques.", "- La automatización depende del ciclo de actualización del CSV oficial; esta tarea no garantiza que la fuente haya publicado ya el resultado."].join("\n")+"\n";
await writeFile(resolve(dir,"latest-report.md"),report,"utf8");
await writeFile(resolve(dir,"latest-summary.json"),JSON.stringify({generatedAt:stamp,sourceSha256:sha,latestDrawId:latest.drawId,targetDrawId:target,summary,paired},null,2)+"\n","utf8");
console.log(report);
