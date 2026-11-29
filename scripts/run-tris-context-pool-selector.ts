#!/usr/bin/env tsx
/** Walk-forward context-conditioned pool selection audit, past-only and fixed budget. */
import {readFile,mkdir,writeFile} from "node:fs/promises";import {createHash} from "node:crypto";import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";import {buildResearchPools,type ResearchPoolMethod} from "../src/research-core";
import {classifyPastOnlyRegimes} from "../src/research/past-only-regime-classifier";
import {learnContextSelector,evaluateContextSelector,type ContextPoolObservation} from "../src/research/context-pool-selector-audit";import {pairedDrawInference} from "../src/research/context-pool-selector-inference";
const file=process.argv[2];if(!file){console.error("Usage: npm run research:context-pool-selector -- CSV");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imp=importTrisCsv(csv),draws=imp.validation.valid;
if(imp.validation.errors.length||imp.validation.warnings.some(w=>w.startsWith("draw gap ")))throw new Error("Canonical history invalid or non-contiguous.");
const sha=createHash("sha256").update(csv).digest("hex"),methods:ResearchPoolMethod[]=["frequency","long-absence","short-absence","balanced","recent-frequency","balanced-80-20","balanced-70-30"],size=5,window=50;
const minTrain=1000,remain=draws.length-minTrain,discoveryEnd=minTrain+Math.floor(remain*.6),validationEnd=minTrain+Math.floor(remain*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:draws.length}];
const regime=classifyPastOnlyRegimes(draws,draws[0].drawId+50,draws.at(-1)!.drawId,{referenceWindow:25,recentWindow:25});
const labelMap=new Map(regime.labels.map(x=>[x.drawId,x.regimeId]));
const byPosition:ContextPoolObservation[][]=Array.from({length:5},()=>[]);
for(let i=50;i<draws.length;i++){
 const context=labelMap.get(draws[i].drawId);if(!context)continue;
 const history=draws.slice(Math.max(0,i-window),i);
 for(let pos=0;pos<5;pos++){
  const ranking=buildResearchPools(history.map(d=>d.digits[pos]),methods,size,window);
  const ctx=context+"|R"+(pos+1);
  for(const method of methods)byPosition[pos].push({context:ctx,pool:method,candidates:ranking[method]!,target:draws[i].digits[pos],drawId:draws[i].drawId});
 }
}
const rules=byPosition.map(rows=>learnContextSelector(rows.filter(r=>r.drawId>=draws[minTrain].drawId&&r.drawId<draws[discoveryEnd].drawId),25,"frequency"));
const phaseReports:any[]=[];
for(const phase of phases.filter(p=>p.phase!=="discovery")){
 const drawDiffs=new Map<number,{sum:number;count:number}>();
 const perPosition=byPosition.map((rows,pos)=>{
  const pRows=rows.filter(r=>r.drawId>=draws[phase.start].drawId&&r.drawId<=draws[phase.end-1].drawId);
  const evaluation=evaluateContextSelector(pRows,rules[pos],"frequency",phase.phase,"frequency");
  const learned=new Map(rules[pos].map(rule=>[rule.context,rule.selectedPool]));
  for(const base of pRows.filter(r=>r.pool==="frequency")){
   const selectedPool=learned.get(base.context)??"frequency";
   const selected=pRows.find(r=>r.context===base.context&&r.drawId===base.drawId&&r.pool===selectedPool);
   if(!selected)throw new Error("missing selected-pool record for paired draw inference");
   const difference=Number(selected.candidates.includes(selected.target))-Number(base.candidates.includes(base.target));
   const bucket=drawDiffs.get(base.drawId)??{sum:0,count:0};bucket.sum+=difference;bucket.count++;drawDiffs.set(base.drawId,bucket);
  }
  return {position:pos+1,...evaluation};
 });
 const tested=perPosition.reduce((s,r)=>s+r.tested,0),hits=perPosition.reduce((s,r)=>s+r.hits,0),baseHits=perPosition.reduce((s,r)=>s+r.baselineHits,0);
 const pairedInference=pairedDrawInference([...drawDiffs].map(([drawId,v])=>({drawId,difference:v.count?v.sum/v.count:0})),5000,20261129);
 phaseReports.push({phase:phase.phase,tested,hits,hitRate:tested?hits/tested:0,baselineHits:baseHits,baselineRate:tested?baseHits/tested:0,deltaVsBaseline:tested?(hits-baseHits)/tested:0,coverage:perPosition.reduce((s,r)=>s+r.coverage*r.tested,0)/Math.max(1,tested),pairedInference,perPosition});
}
const ruleReport=rules.flat().map(r=>({...r,position:Number(r.context.match(/\|R(\d+)$/)?.[1]??0)}));
const output={method:"tris-context-conditioned-selector-v1",generatedAt:new Date().toISOString(),sourceFile:basename(file),sha256:sha,validDraws:draws.length,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],candidateMethods:methods,candidatePoolSize:size,historyWindow:window,regimeClassifier:regime.method,regimeWarmup:regime.warmupDraws,phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),minimumContextSupport:25,selectorRules:ruleReport,phaseReports,limitations:["Context features are past-only; selector rules are learned exclusively in discovery.","Pool candidates and selector use the same fixed pool size and historical target draws.","Validation/holdout are chronological and are not used to learn context-to-pool rules.","Context labels are descriptive threshold-based classifications, not forecasts or causal states.","Digit inclusion is not prize probability, EV, or evidence of predictive edge; many contexts/methods may create selection bias.","This audit does not change production pools, rankings, weights, forecast snapshots, or the prospective ledger."]};
const dir=resolve("reports/context-pool-selector");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";const lines=["# TRIS · selector contextual de pools walk-forward","","## Diseño","- Histórico: "+basename(file)+"; SHA-256: "+sha,"- Métodos: "+methods.join(", "),"- Tamaño pool fijo: "+size+"; ventana de entrenamiento: "+window,"- Contexto: clasificador past-only (25 concursos de referencia + 25 recientes), combinado con posición R1–R5.","- Selector: tasa de inclusión de Discovery; mínimo 25 objetivos por contexto; fallback Frequency.","- División cronológica 60/20/20 de concursos posteriores a 1000 sorteos de calentamiento.","","## Resultados emparejados por fase","| Fase | N | Selector | Frecuencia | Δ pp | IC95% draw-cluster | p permutación | Cobertura |","|---|---:|---:|---:|---:|---:|---:|---:|",...phaseReports.map(r=>"| "+r.phase+" | "+r.tested+" | "+pct(r.hitRate)+" | "+pct(r.baselineRate)+" | "+((r.deltaVsBaseline*100).toFixed(2))+" | ["+(r.pairedInference.bootstrap95.map((v:number)=>(v*100).toFixed(2)).join(", "))+" pp] | "+r.pairedInference.signPermutationP.toFixed(4)+" | "+pct(r.coverage)+" |"),"","## Por posición","| Fase | Pos | Selector | Frecuencia | Δ pp | Cobertura |","|---|---:|---:|---:|---:|---:|",...phaseReports.flatMap(r=>r.perPosition.map((x:any)=>"| "+r.phase+" | R"+x.position+" | "+pct(x.hitRate)+" | "+pct(x.baselineRate)+" | "+(x.deltaVsBaseline*100).toFixed(2)+" | "+pct(x.coverage)+" |")),"","## Reglas aprendidas (Discovery)","| Pos | Contexto | Pool elegido | Soporte | Hits | Tasa | Fallback |","|---|---|---|---:|---:|---:|---|",...ruleReport.map(r=>"| R"+r.position+" | "+r.context+" | "+r.selectedPool+" | "+r.discoveryTested+" | "+r.discoveryHits+" | "+pct(r.discoveryRate)+" | "+r.fallback+" |"),"","## Inferencia emparejada","- Unidad bootstrap/permutación: concurso completo (cinco posiciones agrupadas).","- IC95% bootstrap por concurso; p bilateral de permutación de signos sobre diferencias emparejadas; 5000 repeticiones, semilla fija.","- Interpretación exploratoria; ajuste por múltiples comparaciones/contextos no incluido.","","## Limitaciones",...output.limitations.map(x=>"- "+x)].join("\n");
await writeFile(resolve(dir,"latest.md"),lines);console.log(lines);
