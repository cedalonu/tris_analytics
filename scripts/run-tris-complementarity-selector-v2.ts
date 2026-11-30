#!/usr/bin/env tsx
/**
 * Walk-forward complementarity selector for the six TRIS proposal strategies.
 * Reconstructs proposal candidates chronologically using compact trailing state
 * and incremental global counts. The selector trains only on preceding draws.
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildAdaptiveSelection, type ProposalKind } from "../src/research/adaptive-selection-engine";
import type { AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw={drawId:number;digits:Digit[]};
type Strategy=ProposalKind|"mixture";
type CandidateSets=Record<Strategy,Digit[]>;
type EvalRow={drawId:number;position:number;actual:Digit;candidates:CandidateSets;comboHits:Record<string,boolean>;selected:string[];selectedUnion:Digit[];hit:boolean;unionSize:number;fixedHit:boolean;consensusHit:boolean;individualHits:Record<string,boolean>};
const input=resolve(process.argv[2]??"data/canonical/Tris.csv");
const outDir=resolve("reports/complementarity-selector-v2");
const raw=(await readFile(input,"utf8")).replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=raw.shift()!.split(",").map(s=>s.trim().toUpperCase());
const col=(s:string)=>header.indexOf(s);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw new Error("CSV requiere CONCURSO,R1-R5.");
const draws:Draw[]=raw.map((line,i)=>{const c=line.split(",");const id=Number(c[col("CONCURSO")]);const digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(id)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("Fila inválida "+(i+2));return {drawId:id,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++)if(draws[i].drawId===draws[i-1].drawId)throw new Error("Concurso duplicado "+draws[i].drawId);
if(draws.length<150)throw new Error("Se requieren 150 concursos para warmup y ventana walk-forward.");
const poolSize=3,budget=5,trainWindow=50,evaluationWindow=100,historyWindow=400,metaHistoryDraws=180;
const strategies:Strategy[]=["adaptive","continuity","transition","equilibrium","pool-consensus","mixture"];
const names:Record<Strategy,string>={adaptive:"Adaptativa",continuity:"Continuidad",transition:"Transición",equilibrium:"Equilibrio","pool-consensus":"Consenso 14 pools",mixture:"Mezcla meta-adaptativa"};
const combos:Strategy[][]=[];
for(let a=0;a<strategies.length;a++)for(let b=a+1;b<strategies.length;b++)for(let c=b+1;c<strategies.length;c++)combos.push([strategies[a],strategies[b],strategies[c]]);
const comboKey=(xs:Strategy[])=>xs.join("+");
const fixedPortfolio:Record<number,Strategy[]>={0:["transition","adaptive","mixture"],1:["pool-consensus","transition","continuity"],2:["pool-consensus","adaptive","mixture"],3:["pool-consensus","continuity","transition"],4:["equilibrium","pool-consensus","transition"]};
const metaOutcomesEarly:AdaptiveProposalOutcome[]=[];
const metaOutcomesByPos:AdaptiveProposalOutcome[][]=Array.from({length:5},()=>[]);
const pastRows:EvalRow[][]=Array.from({length:5},()=>[]);
const globalCountsByPosition:number[][]=Array.from({length:5},()=>Array(10).fill(0));
const auditRows:any[]=[];
const startEval=Math.max(50,draws.length-evaluationWindow);
for(let i=0;i<draws.length;i++){
 const target=draws[i],pending:AdaptiveProposalOutcome[]=[];
 const perDraw:any[]=[];
 for(let p=0;p<5;p++){
  const actual=target.digits[p],history=draws.slice(Math.max(0,i-historyWindow),i).map(d=>d.digits[p]);
  const metaRows=i<20?metaOutcomesEarly:metaOutcomesByPos[p].slice(-metaHistoryDraws*5);
  const result=buildAdaptiveSelection(history,p as Pos,poolSize,[budget],{
   beforeDrawId:target.drawId,outcomes:metaRows,globalCounts:globalCountsByPosition[p],historyCount:i,
   selectorOptions:{skipValidation:true},
  });
  const candidates={} as CandidateSets;
  for(const proposal of result.proposals)candidates[proposal.kind]=proposal.budgets.find(b=>b.size===budget)?.digits??[];
  candidates.mixture=result.metaBudgets.find(b=>b.size===budget)?.digits??[];
  for(const kind of strategies.filter(k=>k!=="mixture"))pending.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:result.context.regime,kind:kind as ProposalKind,hit:candidates[kind].includes(actual),baselineHit:candidates["pool-consensus"].includes(actual)});
  if(i<startEval){
   const preRow:EvalRow={drawId:target.drawId,position:p,actual,candidates,comboHits:{},selected:[],selectedUnion:[],hit:false,unionSize:0,fixedHit:false,consensusHit:candidates["pool-consensus"].includes(actual),individualHits:Object.fromEntries(strategies.map(k=>[k,candidates[k].includes(actual)]))};
   pastRows[p].push(preRow);if(pastRows[p].length>historyWindow*2)pastRows[p].shift();
   continue;
  }
  const training=pastRows[p].slice(-trainWindow);
  const comboMetrics=combos.map(combo=>{
    const key=comboKey(combo);
    const covered=training.filter(row=>combo.some(k=>row.candidates[k].includes(row.actual))).length;
    const meanUnion=training.length?training.reduce((sum,row)=>sum+new Set(combo.flatMap(k=>row.candidates[k])).size,0)/training.length:0;
    const diversity=training.length?training.reduce((sum,row)=>{const sets=combo.map(k=>new Set(row.candidates[k]));let pair=0,count=0;for(let x=0;x<sets.length;x++)for(let y=x+1;y<sets.length;y++){const inter=[...sets[x]].filter(d=>sets[y].has(d)).length;const union=new Set([...sets[x],...sets[y]]).size;pair+=union?1-inter/union:0;count++;}return sum+(count?pair/count:0);},0)/training.length:0;
    return {combo,key,coverage:training.length?covered/training.length:0,covered,meanUnion,diversity};
  }).sort((x,y)=>y.coverage-x.coverage||y.diversity-x.diversity||x.meanUnion-y.meanUnion||x.key.localeCompare(y.key));
  const selected=comboMetrics[0].combo,union=[...new Set(selected.flatMap(k=>candidates[k]))].sort((a,b)=>a-b);
  const fixed=fixedPortfolio[p],fixedUnion=[...new Set(fixed.flatMap(k=>candidates[k]))],consensus=candidates["pool-consensus"];
  const row:EvalRow={drawId:target.drawId,position:p,actual,candidates,comboHits:Object.fromEntries(combos.map(combo=>[comboKey(combo),combo.some(k=>candidates[k].includes(actual))])),selected:selected.map(k=>k),selectedUnion:union,hit:union.includes(actual),unionSize:union.length,fixedHit:fixedUnion.includes(actual),consensusHit:consensus.includes(actual),individualHits:Object.fromEntries(strategies.map(k=>[k,candidates[k].includes(actual)]))};
  pastRows[p].push(row);if(pastRows[p].length>historyWindow*2)pastRows[p].shift();
  perDraw.push({position:p+1,actual,selected:selected.map(k=>names[k]),selectorTraining:{draws:training.length,bestTrainCoverage:comboMetrics[0].coverage,bestTrainDiversity:comboMetrics[0].diversity,meanUnionSize:comboMetrics[0].meanUnion,top3:comboMetrics.slice(0,3).map(m=>({strategies:m.combo.map(k=>names[k]),coverage:m.coverage,diversity:m.diversity,meanUnionSize:m.meanUnion}))},candidatesByStrategy:Object.fromEntries(strategies.map(k=>[names[k],candidates[k]])),unionCandidates:union,unionHit:row.hit,fixedPortfolio:fixed.map(k=>names[k]),fixedUnionHit:row.fixedHit,consensusHit:row.consensusHit});
 }
 if(i<20)metaOutcomesEarly.push(...pending);
 for(const row of pending)metaOutcomesByPos[row.position].push(row);
 for(const p of [0,1,2,3,4])while(metaOutcomesByPos[p].length>metaHistoryDraws*5)metaOutcomesByPos[p].splice(0,5);
 for(let p=0;p<5;p++)globalCountsByPosition[p][target.digits[p]]++;
 if(i>=startEval)auditRows.push({drawId:target.drawId,digits:target.digits,positions:perDraw,selectorHits:perDraw.filter(x=>x.unionHit).length,fixedPortfolioHits:perDraw.filter(x=>x.fixedUnionHit).length,consensusHits:perDraw.filter(x=>x.consensusHit).length});
}
const positionSummary=Array.from({length:5},(_,p)=>{
 const rows=pastRows[p].filter(r=>r.drawId>=draws[startEval].drawId);
 const strategiesSummary=strategies.map(k=>({strategy:names[k],hits:rows.filter(r=>r.individualHits[k]).length,rate:rows.filter(r=>r.individualHits[k]).length/rows.length}));
 const selectors=rows.map(r=>r.selected);
 const selectionCounts=Object.fromEntries(strategies.map(k=>[names[k],selectors.filter(xs=>xs.includes(k)).length]));
 return {position:p+1,selectorHits:rows.filter(r=>r.hit).length,selectorRate:rows.filter(r=>r.hit).length/rows.length,fixedHits:rows.filter(r=>r.fixedHit).length,fixedRate:rows.filter(r=>r.fixedHit).length/rows.length,consensusHits:rows.filter(r=>r.consensusHit).length,consensusRate:rows.filter(r=>r.consensusHit).length/rows.length,individual:strategiesSummary,selectionCounts,averageUnionSize:rows.reduce((s,r)=>s+r.unionSize,0)/rows.length};
});
const summarize=(field:string)=>{const n=auditRows.length;const hits=auditRows.reduce((s,r)=>s+r[field],0);return {hits,drawCount:n,rate:hits/(n*5),drawsWith5of5:auditRows.filter(r=>r[field]===5).length,distribution:Object.fromEntries(Array.from({length:6},(_,k)=>[String(k),auditRows.filter(r=>r[field]===k).length]))};};
const selector=summarize("selectorHits"),fixed=summarize("fixedPortfolioHits"),consensus=summarize("consensusHits");
const firstEvalDraw=draws[startEval].drawId;
const trainingContext=draws.slice(Math.max(0,startEval-100),startEval).map(d=>({drawId:d.drawId,positions:Array.from({length:5},(_,p)=>{const r=pastRows[p].find(x=>x.drawId===d.drawId)!;return {position:p+1,actual:r.actual,candidatesByStrategy:Object.fromEntries(strategies.map(k=>[names[k],r.candidates[k]]))};})}));
const payload={generatedAt:new Date().toISOString(),source:input,totalDraws:draws.length,warmupDraws:startEval,evaluationWindow:{firstDraw:firstEvalDraw,lastDraw:draws.at(-1)!.drawId,count:auditRows.length},trainingContext,poolSize,budget,trainingWindow:trainWindow,historyWindowForCandidateReconstruction:historyWindow,metaOutcomeTailDraws:metaHistoryDraws,comboCount:combos.length,positionSummary,overall:{selector,fixedPortfolio:fixed,consensus},drawEvidence:auditRows,warnings:["Selector trios are selected using only candidate-hit evidence from prior draws.","Candidate reconstruction uses the trailing 400 draws plus incremental all-history digit counts; this is equivalent to the model's 200/400-window signals and global-frequency inputs.","Meta-adaptive proposal weights use a rolling 180-draw outcome tail (six half-lives) after warmup; this truncates a small exponential-weight tail to keep the historical audit tractable.","Selection ties: training coverage, average pairwise Jaccard diversity, smaller mean union size, deterministic lexical order.","Historical walk-forward evidence is not calibrated lottery odds or a guarantee. Random-null and prospective validation remain required."]};
const md=["# V2 · Selector adaptativo por complementariedad","",`Evaluación walk-forward: concursos ${payload.evaluationWindow.firstDraw}–${payload.evaluationWindow.lastDraw} (${auditRows.length}); warmup previo ${startEval}; entrenamiento rolling ${trainWindow}; pool ${poolSize}; candidatos ${budget} por estrategia/posición.`,"","## Comparación principal","", "| Selector V2 | Cartera fija provisional | Consenso |","|---|---|---|",`| ${selector.hits}/${selector.drawCount*5} (${(selector.rate*100).toFixed(1)}%) | ${fixed.hits}/${fixed.drawCount*5} (${(fixed.rate*100).toFixed(1)}%) | ${consensus.hits}/${consensus.drawCount*5} (${(consensus.rate*100).toFixed(1)}%) |`,"",`5/5 completos: selector ${selector.drawsWith5of5}/${selector.drawCount}; cartera fija ${fixed.drawsWith5of5}; consenso ${consensus.drawsWith5of5}.`,"","## Resultados por posición","", "| Posición | Selector V2 | Fija | Consenso | Unión media | Frecuencia seleccionada por estrategia |","|---|---:|---:|---:|---:|---|",...positionSummary.map(s=>`| R${s.position} | ${s.selectorHits}/${auditRows.length} (${(s.selectorRate*100).toFixed(1)}%) | ${s.fixedHits}/${auditRows.length} (${(s.fixedRate*100).toFixed(1)}%) | ${s.consensusHits}/${auditRows.length} (${(s.consensusRate*100).toFixed(1)}%) | ${s.averageUnionSize.toFixed(2)} | ${Object.entries(s.selectionCounts).map(([k,v])=>k+`:${v}`).join("; ")} |`),"","## Distribución 0–5 posiciones cubiertas","", "| Cubiertas | Selector | Fija | Consenso |","|---:|---:|---:|---:|",...Array.from({length:6},(_,k)=>`| ${k}/5 | ${selector.distribution[String(k)]} | ${fixed.distribution[String(k)]} | ${consensus.distribution[String(k)]} |`),"","## Integridad y cautelas",...payload.warnings.map(w=>"- "+w),"","El JSON incluye 100 sorteos de evaluación y 100 sorteos de contexto previo para pruebas de ventana."].join("\n");
await mkdir(outDir,{recursive:true});await writeFile(resolve(outDir,"latest.json"),JSON.stringify(payload,null,2)+"\n");await writeFile(resolve(outDir,"latest.md"),md+"\n");console.log(JSON.stringify({window:payload.evaluationWindow,overall:payload.overall,positionSummary,outDir}));
