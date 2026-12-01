#!/usr/bin/env tsx
/**
 * Phase 5 first-rank signal audit. Research-only; strictly chronological reconstruction.
 * Optional third CLI argument sets the historical evaluation window (minimum 500 draws).
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { buildAdaptiveSelection, type ProposalKind } from "../src/research/adaptive-selection-engine";
import type { AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw={drawId:number;digits:Digit[]};
type Method="adaptive"|"continuity"|"transition"|"equilibrium"|"pool-consensus"|"mixture";
const methods:Method[]=["adaptive","continuity","transition","equilibrium","pool-consensus","mixture"];
const labels:Record<Method,string>={adaptive:"Adaptativa",continuity:"Continuidad",transition:"Transición",equilibrium:"Equilibrio","pool-consensus":"Consenso 14 pools",mixture:"Mezcla meta-adaptativa"};
const input=resolve(process.argv[2]??"data/canonical/Tris.csv"), out=resolve("reports/phase-5-first-rank-signal");
const csv=await readFile(input,"utf8"),sha=createHash("sha256").update(csv).digest("hex");
const manifest=JSON.parse(await readFile(resolve("data/canonical/source-manifest.json"),"utf8"));
if(sha!==manifest.sha256)throw new Error("SHA-256 canonical CSV does not match manifest; stop audit.");
const raw=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=raw.shift()!.split(",").map(s=>s.trim().toUpperCase()),col=(x:string)=>header.indexOf(x);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw new Error("Canonical CSV requires CONCURSO and R1-R5.");
const draws:Draw[]=raw.map((line,i)=>{const c=line.split(","),id=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(id)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw new Error("Invalid row "+(i+2));return {drawId:id,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++)if(draws[i].drawId===draws[i-1].drawId)throw new Error("Duplicate draw "+draws[i].drawId);
const requestedEvalN=Number(process.argv[3]??1000);
if(!Number.isInteger(requestedEvalN)||requestedEvalN<500)throw new Error("Evaluation window must be an integer >= 500 draws.");
const evalN=Math.min(requestedEvalN,draws.length),start=draws.length-evalN,prelude=Math.min(180,start),buildStart=Math.max(150,start-prelude);
if(evalN<500)console.warn("DIAGNOSTIC ONLY: fewer than 500 eligible evaluation draws.");
const pool=3,budget=1,historyWindow=400,metaWindow=180;
const outcomesByPosition:AdaptiveProposalOutcome[][]=Array.from({length:5},()=>[]);
const records:{drawId:number;position:number;actual:Digit;hits:Record<Method,boolean>;rank:Record<Method,Digit>;priorMode:Digit;priorModeHit:boolean}[]=[];
const globalCounts:Array<number[]>=Array.from({length:5},()=>Array(10).fill(0));
for(let i=buildStart;i<draws.length;i++){
 const target=draws[i],pending:AdaptiveProposalOutcome[][]=Array.from({length:5},()=>[]);
 for(let p=0;p<5;p++){
  const prior=draws.slice(Math.max(0,i-historyWindow),i).map(d=>d.digits[p]);
  const result=buildAdaptiveSelection(prior,p as Pos,pool,[budget],{beforeDrawId:target.drawId,outcomes:outcomesByPosition[p].slice(-metaWindow*5),globalCounts:globalCounts[p],historyCount:i,selectorOptions:{skipValidation:true}});
  const rank:Record<Method,Digit>={adaptive:result.proposals.find(x=>x.kind==="adaptive")!.ranking[0].digit,continuity:result.proposals.find(x=>x.kind==="continuity")!.ranking[0].digit,transition:result.proposals.find(x=>x.kind==="transition")!.ranking[0].digit,equilibrium:result.proposals.find(x=>x.kind==="equilibrium")!.ranking[0].digit,"pool-consensus":result.proposals.find(x=>x.kind==="pool-consensus")!.ranking[0].digit,mixture:result.metaBudgets.find(x=>x.size===budget)!.digits[0]};
  const hits=Object.fromEntries(methods.map(m=>[m,rank[m]===target.digits[p]])) as Record<Method,boolean>;
  if(i>=start){
   const counts=globalCounts[p],max=Math.max(...counts),priorMode=counts.indexOf(max) as Digit;
   records.push({drawId:target.drawId,position:p,actual:target.digits[p],hits,rank,priorMode,priorModeHit:target.digits[p]===priorMode});
  }
  for(const kind of ["adaptive","continuity","transition","equilibrium","pool-consensus"] as ProposalKind[])pending[p].push({targetDrawId:target.drawId,position:p,poolSize:pool,budget,regime:result.context.regime,kind,hit:rank[kind]===target.digits[p],baselineHit:rank["pool-consensus"]===target.digits[p]});
 }
 for(let p=0;p<5;p++){outcomesByPosition[p].push(...pending[p]);while(outcomesByPosition[p].length>metaWindow*5)outcomesByPosition[p].splice(0,5);globalCounts[p][target.digits[p]]++;}
}
const n=records.length;
function logFactorial(n:number){let sum=0;for(let i=2;i<=n;i++)sum+=Math.log(i);return sum;}
function binomPmf(k:number,n:number,p:number){return Math.exp(logFactorial(n)-logFactorial(k)-logFactorial(n-k)+k*Math.log(p)+(n-k)*Math.log1p(-p));}
function binomTail(k:number,n:number,p:number){
 if(k<=0)return 1;if(k>n)return 0;
 const mean=n*p;
 if(k>mean){
  let prob=binomPmf(k,n,p),sum=prob;
  for(let j=k;j<n;j++){prob*=((n-j)/(j+1))*(p/(1-p));sum+=prob;}
  return Math.min(1,sum);
 }
 const upper=k-1;if(upper<0)return 1;
 let prob=binomPmf(upper,n,p),lower=prob;
 for(let j=upper;j>0;j--){prob*=((j)/(n-j+1))*((1-p)/p);lower+=prob;}
 return Math.max(0,Math.min(1,1-lower));
}
function wilson(k:number,n:number){const z=1.959963984540054,ph=k/n,den=1+z*z/n,center=(ph+z*z/(2*n))/den,half=z*Math.sqrt(ph*(1-ph)/n+z*z/(4*n*n))/den;return {low:center-half,high:center+half};}
function exactDiscordantWins(w:number,l:number){const d=w+l;return d?binomTail(w,d,.5):1;}
function holm(ps:number[]){const ord=ps.map((p,i)=>({p,i})).sort((a,b)=>a.p-b.p),adj=Array(ps.length).fill(1);let running=0;for(let r=0;r<ord.length;r++){running=Math.max(running,Math.min(1,(ord.length-r)*ord[r].p));adj[ord[r].i]=running;}return adj;}
const summaries=methods.map(m=>{const hits=records.filter(r=>r.hits[m]).length,base=records.filter(r=>r.priorModeHit).length;const wins=records.filter(r=>r.hits[m]&&!r.hits["pool-consensus"]).length,losses=records.filter(r=>!r.hits[m]&&r.hits["pool-consensus"]).length;const modeWins=records.filter(r=>r.hits[m]&&!r.priorModeHit).length,modeLosses=records.filter(r=>!r.hits[m]&&r.priorModeHit).length;const blocks=Array.from({length:10},(_,b)=>{const lo=Math.floor(b*n/10),hi=Math.floor((b+1)*n/10),slice=records.slice(lo,hi);const h=slice.filter(r=>r.hits[m]).length;return {block:b+1,fromDraw:slice[0]?.drawId,toDraw:slice.at(-1)?.drawId,n:slice.length,hits:h,rate:h/slice.length};});return {method:m,label:labels[m],hits,n,rate:hits/n,uniformRate:.1,diffUniformPp:100*(hits/n-.1),uniformPExact:binomTail(hits,n,.1),priorModeHits:records.filter(r=>r.priorModeHit).length,priorModeRate:base/n,diffPriorModePp:100*(hits/n-base/n),pairedMcNemarWins:wins,pairedMcNemarLosses:losses,pairedPExact:exactDiscordantWins(wins,losses),priorModePairedWins:modeWins,priorModePairedLosses:modeLosses,priorModePairedPExact:exactDiscordantWins(modeWins,modeLosses),holmP:0,ci95:wilson(hits,n),blocks,positiveBlocks:blocks.filter(b=>b.rate>.1).length};});
const adj=holm(summaries.map(s=>s.uniformPExact));summaries.forEach((s,i)=>s.holmP=adj[i]);
const byDraw=Array.from(new Set(records.map(r=>r.drawId))).map(drawId=>{const rr=records.filter(r=>r.drawId===drawId);return {drawId,hitCount:Object.fromEntries(methods.map(m=>[m,rr.filter(r=>r.hits[m]).length]))};});
const drawDistribution=Object.fromEntries(methods.map(m=>[m,Object.fromEntries(Array.from({length:6},(_,k)=>[k,byDraw.filter(d=>d.hitCount[m]===k).length]))]));

// Cluster bootstrap preserves the 5-position grouping within each draw.
function makeRng(seed:number){let x=seed>>>0;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};}
const rng=makeRng(20261130),drawGroups=byDraw.map(d=>records.filter(r=>r.drawId===d.drawId));
const groupVectors=drawGroups.map(g=>[g.filter(r=>r.priorModeHit).length,...methods.map(m=>g.filter(r=>r.hits[m]).length)]);
const bootstrapRates:Record<Method,number[]> = Object.fromEntries(methods.map(m=>[m,[]])) as Record<Method,number[]>;
const bootstrapDiffs:Record<Method,number[]> = Object.fromEntries(methods.map(m=>[m,[]])) as Record<Method,number[]>;
for(let b=0;b<10000;b++){
 let baseHits=0;const hitTotals:Record<Method,number> = Object.fromEntries(methods.map(m=>[m,0])) as Record<Method,number>;
 for(let d=0;d<drawGroups.length;d++){const v=groupVectors[Math.floor(rng()*groupVectors.length)];baseHits+=v[0];for(let mi=0;mi<methods.length;mi++)hitTotals[methods[mi]]+=v[mi+1];}
 const total=drawGroups.length*5;
 for(const m of methods){bootstrapRates[m].push(hitTotals[m]/total);bootstrapDiffs[m].push((hitTotals[m]-baseHits)/total);}
}
function percentile(xs:number[],q:number){const sorted=[...xs].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.floor(q*(sorted.length-1)))];}
const clusterIntervals=Object.fromEntries(methods.map(m=>[m,{rateCI95:[percentile(bootstrapRates[m],.025),percentile(bootstrapRates[m],.975)],diffVsPriorModeCI95:[percentile(bootstrapDiffs[m],.025),percentile(bootstrapDiffs[m],.975)]}]));

const positionSummary=Array.from({length:5},(_,p)=>({position:p+1,methods:Object.fromEntries(methods.map(m=>{const rr=records.filter(r=>r.position===p),h=rr.filter(r=>r.hits[m]).length;return [m,{hits:h,n:rr.length,rate:h/rr.length,uniformP:binomTail(h,rr.length,.1)}]}))}));
const payload={protocol:"phase-5-first-rank-signal-v1",generatedAt:new Date().toISOString(),source:input,sourceSha256:sha,manifest,drawCount:draws.length,evaluationDraws:evalN,firstDraw:draws[start]?.drawId,lastDraw:draws.at(-1)?.drawId,positions:5,observations:n,methodPoolSize:pool,primaryBudget:budget,metaHistoryWindowDraws:metaWindow,historyWindowDraws:historyWindow,confirmatoryEligible:evalN>=500,methods:summaries,positionSummary,drawDistribution,clusterIntervals,rawObservations:records,warnings:["Strict rolling-origin reconstruction; no target or future result enters its forecast.","Primary endpoint is first-ranked digit hit per position, not a draw-level probability.","Uniform p-values are exact one-sided binomial tests at p=0.10, assuming position-observation independence; Holm correction covers six methods. Cluster-bootstrap CIs resample draws, preserving the five positions together.","Paired method vs prior-mode rates are reported descriptively; prior-mode baseline is trained only on prior history.","The meta-adaptive method uses only outcomes from earlier draws and the frozen engine default parameters.","Historical discovery does not establish predictive advantage; prospective replication remains required."]};
await mkdir(out,{recursive:true});
const md=["# Phase 5 — First-rank signal audit","",`- Eligible evaluation draws: ${evalN} (${payload.firstDraw}–${payload.lastDraw})`,`- Position observations: ${n}`,`- Canonical SHA-256: ${sha}`,`- Status: ${evalN>=500?"diagnostic; no confirmatory claim without prospective replication":"underpowered diagnostic"}`,"","| Method | Hits | Rate | vs uniform (pp) | Exact p | Holm p | Prior-mode hits | Prior-mode rate | vs prior mode (pp) | Positive blocks | 95% Wilson CI |","|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",...summaries.map(s=>`| ${s.label} | ${s.hits}/${s.n} | ${(100*s.rate).toFixed(2)}% | ${s.diffUniformPp.toFixed(2)} | ${s.uniformPExact.toFixed(5)} | ${s.holmP.toFixed(5)} | ${s.priorModeHits}/${s.n} | ${(100*s.priorModeRate).toFixed(2)}% | ${s.diffPriorModePp.toFixed(2)} | ${s.positiveBlocks}/10 | ${(100*s.ci95.low).toFixed(2)}–${(100*s.ci95.high).toFixed(2)}% |`),"","## Chronological block rates","",...summaries.flatMap(s=>[`### ${s.label}`,"","| Block | Draw range | Hits/n | Rate |","|---:|---|---:|---:|",...s.blocks.map(b=>`| ${b.block} | ${b.fromDraw}–${b.toDraw} | ${b.hits}/${b.n} | ${(100*b.rate).toFixed(2)}% |`),""])];
const clusterMarkdown=["## Cluster-bootstrap intervals (resampling draws, preserving positions)","","| Method | Cluster CI rate | Cluster CI vs prior mode |","|---|---|---|",...methods.map(m=>"| "+labels[m]+" | "+(100*clusterIntervals[m].rateCI95[0]).toFixed(2)+"–"+(100*clusterIntervals[m].rateCI95[1]).toFixed(2)+"% | "+(100*clusterIntervals[m].diffVsPriorModeCI95[0]).toFixed(2)+" to "+(100*clusterIntervals[m].diffVsPriorModeCI95[1]).toFixed(2)+" pp |"),"","## Position-specific R1–R5 results","","| Position | Method | Hits/n | Rate | Exact p |","|---:|---|---:|---:|---:|",...positionSummary.flatMap(ps=>methods.map(m=>{const x=ps.methods[m];return "| R"+ps.position+" | "+labels[m]+" | "+x.hits+"/"+x.n+" | "+(100*x.rate).toFixed(2)+"% | "+x.uniformP.toFixed(5)+" |"}))]; md.push("",clusterMarkdown.join("\\n"),"","## Draw-level 0–5 position hit distributions","",...methods.map(m=>"- **"+labels[m]+":** "+Object.entries(drawDistribution[m]).map(([k,v])=>k+"/5="+v).join("; ")+".") ,"","## Paired controls","",...summaries.map(s=>"- "+s.label+": vs pool-consensus "+s.pairedMcNemarWins+"/"+s.pairedMcNemarLosses+" (p="+s.pairedPExact.toFixed(5)+"); vs prior-mode "+s.priorModePairedWins+"/"+s.priorModePairedLosses+" (p="+s.priorModePairedPExact.toFixed(5)+")."),"","## Interpretation guardrails","",...payload.warnings.map(w=>"- "+w),"");
await writeFile(resolve(out,"latest.md"),md.join("\n"));
await writeFile(resolve(out,"latest.md"),md.join("\n"));
console.log(JSON.stringify({output:out,sha,evalDraws:evalN,observations:n,methods:summaries.map(s=>({method:s.method,hits:s.hits,rate:s.rate,p:s.uniformPExact,holm:s.holmP}))},null,2));
