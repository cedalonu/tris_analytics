#!/usr/bin/env tsx
/**
 * Reproducible walk-forward audit of the integrated 15-slot TRIS proposal portfolio.
 * Uses the canonical CSV and strict chronology: target draw is evaluated before its
 * outcomes are added to the meta-adaptive selector's memory.
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildAdaptiveSelection, type ProposalKind } from "../src/research/adaptive-selection-engine";
import type { AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw={drawId:number;digits:Digit[]};
const input=resolve(process.argv[2]??"data/canonical/Tris.csv");
const outDir=resolve("reports/integrated-portfolio");
const raw=(await readFile(input,"utf8")).replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=raw.shift()!.split(",").map(s=>s.trim().toUpperCase());
const col=(s:string)=>header.indexOf(s);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw new Error("CSV requiere CONCURSO,R1-R5.");
const draws:Draw[]=raw.map((line,i)=>{const c=line.split(",");const drawId=Number(c[col("CONCURSO")]);const digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("Fila inválida "+(i+2));return {drawId,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++)if(draws[i].drawId===draws[i-1].drawId)throw new Error("Concurso duplicado "+draws[i].drawId);
const targets=draws.slice(-20);
if(targets.length!==20)throw new Error("Se requieren al menos 20 sorteos.");
const poolSize=3,budget=5;
const kinds:ProposalKind[]=["adaptive","continuity","transition","equilibrium","pool-consensus"];
const names:Record<string,string>={adaptive:"Adaptativa",continuity:"Continuidad",transition:"Transición",equilibrium:"Equilibrio","pool-consensus":"Consenso 14 pools",mixture:"Mezcla meta-adaptativa"};
// Portfolio is the agreed provisional selection; R4's third strategy tie-break is explicitly noted.
const portfolio:Record<number,string[]>={0:["transition","adaptive","mixture"],1:["pool-consensus","transition","continuity"],2:["pool-consensus","adaptive","mixture"],3:["pool-consensus","continuity","transition"],4:["equilibrium","pool-consensus","transition"]};
const outcomes:AdaptiveProposalOutcome[]=[];
const rows:any[]=[];
for(const target of targets){
 const idx=draws.findIndex(d=>d.drawId===target.drawId),history=draws.slice(0,idx);
 const pending:AdaptiveProposalOutcome[]=[];
 const positionRows:any[]=[];
 for(let p=0;p<5;p++){
  const actual=target.digits[p];
  const result=buildAdaptiveSelection(history.map(d=>d.digits[p]),p as Pos,poolSize,[budget],{beforeDrawId:target.drawId,outcomes});
  const candidates:Record<string,Digit[]>={};
  for(const proposal of result.proposals)candidates[proposal.kind]=proposal.budgets.find(b=>b.size===budget)?.digits??[];
  candidates.mixture=result.metaBudgets.find(b=>b.size===budget)?.digits??[];
  for(const kind of kinds){const hit=candidates[kind].includes(actual);pending.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:result.context.regime,kind,hit,baselineHit:(candidates["pool-consensus"]??[]).includes(actual)});}
  const selected=portfolio[p];
  const union=[...new Set(selected.flatMap(k=>candidates[k]??[]))].sort((a,b)=>a-b);
  // Marginal gains depend on the fixed order, so record both slot hits and order-based incremental gain.
  let covered=false;const marginal=selected.map(kind=>{const hit=candidates[kind].includes(actual),newHit=hit&&!covered;if(hit)covered=true;return {strategy:names[kind],hit,newHit,candidates:candidates[kind]};});
  positionRows.push({position:p+1,actual,selected:selected.map(k=>names[k]),candidatesByStrategy:Object.fromEntries(Object.entries(candidates).map(([k,v])=>[names[k],v])),unionCandidates:union,unionHit:union.includes(actual),marginal});
 }
 rows.push({drawId:target.drawId,digits:target.digits,positions:positionRows,portfolioHits:positionRows.filter(x=>x.unionHit).length});
 outcomes.push(...pending);
}
const positionSummary=Array.from({length:5},(_,p)=>{const r=rows.map(x=>x.positions[p]);const individual=Object.keys(names).filter(k=>k!=="mixture").concat("mixture").map(k=>({strategy:names[k],hits:r.filter(x=>x.candidatesByStrategy[names[k]].includes(x.actual)).length,rate:r.filter(x=>x.candidatesByStrategy[names[k]].includes(x.actual)).length/20}));const selectedHit=r.filter(x=>x.unionHit).length;const marginal=portfolio[p].map(k=>({strategy:names[k],newHits:r.filter(x=>x.marginal.find((m:any)=>m.strategy===names[k])?.newHit).length}));return {position:p+1,portfolioStrategies:portfolio[p].map(k=>names[k]),individual,portfolioUnionHits:selectedHit,portfolioUnionRate:selectedHit/20,marginalAddedHits:marginal};});
const distribution=Object.fromEntries(Array.from({length:6},(_,n)=>[String(n),rows.filter(r=>r.portfolioHits===n).length]));
const fiveOfFive=rows.filter(r=>r.portfolioHits===5).length;
const totalPortfolioPositionHits=rows.reduce((s,r)=>s+r.portfolioHits,0);
const payload={generatedAt:new Date().toISOString(),source:input,drawCount:draws.length,targetWindow:{firstDraw:targets[0].drawId,lastDraw:targets.at(-1)!.drawId,count:20},poolSize,budget,portfolio,selectionNotes:["R4 tercera selección Transición es un desempate provisional en empate de rendimiento agregado; no validado por complementariedad.","R5 incluye Equilibrio, Consenso y Transición, conforme a la cartera provisional."],positionSummary,portfolioSummary:{unionHitsAcrossPositions:totalPortfolioPositionHits,positionEvaluations:100,unionHitRate:totalPortfolioPositionHits/100,drawsWith5of5:fiveOfFive,drawsWith5of5Rate:fiveOfFive/20,distributionOfPositionHitsPerDraw:distribution},drawEvidence:rows,warnings:["Walk-forward: candidatos se generan con historial anterior al sorteo objetivo; la memoria meta-adaptativa se actualiza después de evaluarlo.","Pool 3 y 5 candidatos por posición (configuración de evaluación), no equivale a probabilidad de premio.","El rendimiento se mide por cobertura de dígito posicional, no por coincidencia de boleto completo ni probabilidad de premio.","Esta ventana son los últimos 20 concursos del CSV canónico en la ejecución; validar si coincide exactamente con la ventana de las métricas compartidas previamente."]};
const md=["# Auditoría histórica · cartera integral TRIS","",`Ventana: concursos ${targets[0].drawId}–${targets.at(-1)!.drawId} (20). Pool interno ${poolSize}; ${budget} candidatos por posición.`,"", "## Resultado de cartera","",`- Aciertos posicionales de la unión: ${totalPortfolioPositionHits}/100 = ${(100*totalPortfolioPositionHits/100).toFixed(2)}%`,`- Concursos con cobertura 5/5 posiciones: ${fiveOfFive}/20 = ${(100*fiveOfFive/20).toFixed(2)}%`,"- Distribución de concursos por posiciones cubiertas: "+Object.entries(distribution).map(([k,v])=>`${k}/5: ${v}`).join(" · "),"","## Cobertura y comparación por posición","", "| Posición | Cartera | Unión aciertos | Tasa | Marginal añadido por orden |","|---|---|---:|---:|---|",...positionSummary.map(s=>`| R${s.position} | ${s.portfolioStrategies.join(" + ")} | ${s.portfolioUnionHits}/20 | ${(100*s.portfolioUnionRate).toFixed(1)}% | ${s.marginalAddedHits.map((m:any)=>m.strategy+": "+m.newHits).join("; ")} |`),"","## Estrategias individuales","",...positionSummary.flatMap(s=>[`### R${s.position}`,"| Estrategia | Aciertos | Tasa |","|---|---:|---:|",...s.individual.map((x:any)=>`| ${x.strategy} | ${x.hits}/20 | ${(100*x.rate).toFixed(1)}% |`),""]), "## Notas de integridad",...payload.warnings.map(w=>"- "+w),"","La evidencia por concurso, posición, estrategia y candidatos se guarda en latest.json."].join("\n");
await mkdir(outDir,{recursive:true});await writeFile(resolve(outDir,"latest.json"),JSON.stringify(payload,null,2)+"\n");await writeFile(resolve(outDir,"latest.md"),md+"\n");
console.log(JSON.stringify({window:payload.targetWindow,summary:payload.portfolioSummary,outDir}));
