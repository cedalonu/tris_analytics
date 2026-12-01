import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { buildAdaptiveSelection } from "../src/research/adaptive-selection-engine";
import { PROPOSAL_KINDS, type AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw={drawId:number;digits:Digit[]};
type Phase="discovery"|"validation"|"holdout";
const csv=await readFile(resolve(process.argv[2]??"data/canonical/Tris.csv"),"utf8");
const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(s:string)=>header.indexOf(s);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw Error("CSV requiere CONCURSO y R1-R5.");
const draws:Draw[]=lines.map((line,i)=>{const c=line.split(","),drawId=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Fila inválida "+(i+2));return{drawId,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId)throw Error("Concurso duplicado");if(draws[i].drawId!==draws[i-1].drawId+1)throw Error("Hueco cronológico en "+draws[i].drawId);}
const minTrain=Number(process.env.TRIS_V23_MIN_TRAIN??150),sampleLimit=Math.max(60,Number(process.env.TRIS_V23_SAMPLE_LIMIT??210)),poolSize=3,budget=5;
if(draws.length-minTrain<60)throw Error("Histórico insuficiente para tres fases.");
const eligible=Array.from({length:draws.length-minTrain},(_,k)=>minTrain+k);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,k)=>eligible[Math.floor(k*(eligible.length-1)/(sampleLimit-1))]);
const dEnd=Math.floor(indices.length*.6),vEnd=Math.floor(indices.length*.8);
const phases={discovery:{start:0,end:dEnd},validation:{start:dEnd,end:vEnd},holdout:{start:vEnd,end:indices.length}};
const names=["consensus","continuity","transition","adaptive","equilibrium","complementary","mixture"] as const;
type Strategy=typeof names[number];
const labels:Record<Strategy,string>={consensus:"Consenso",continuity:"Continuidad",transition:"Transición",adaptive:"Adaptativa",equilibrium:"Equilibrio",complementary:"Complementaria",mixture:"Mezcla"};
const ds=Array.from({length:10},(_,i)=>i as Digit);
const rank=(s:number[])=>ds.map(d=>({d,s:s[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
const borda=(rs:Digit[][])=>{const s=Array(10).fill(0);rs.forEach(r=>r.forEach((d,i)=>s[d]+=10-i));return rank(s);};
function complementary(pools:Record<string,Digit[]>,cons:Digit[]){
 const ids=Object.keys(pools).sort(),top=cons.slice(0,3);
 const votes=ds.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const diversity=ds.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sims=top.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let intersection=0;a.forEach(id=>{if(b.has(id))intersection++;});const union=new Set([...a,...b]);return union.size?intersection/union.size:0;});return sims.length?1-sims.reduce((x,y)=>x+y,0)/sims.length:1;});
 const vr=rank(votes),dr=rank(diversity),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);
 return rank(ds.map(d=>.7*v[d]+.3*q[d]));
}
const subsets=(items:Strategy[],maxSize=3)=>{const out:Strategy[][]=[];for(let size=1;size<=Math.min(maxSize,items.length);size++){const visit=(start:number,chosen:Strategy[])=>{if(chosen.length===size){out.push([...chosen]);return;}for(let i=start;i<items.length;i++)visit(i+1,[...chosen,items[i]]);};visit(0,[]);}return out;};
type Metric={phase:Phase;position:number;strategy:Strategy;hits:number;candidateUnique:number;exclusiveWinningHits:number;tested:number};
type PairMetric={phase:Phase;position:number;a:Strategy;b:Strategy;overlap:number;jaccard:number;unionHits:number;tested:number};
type SubsetMetric={phase:Phase;position:number;strategies:Strategy[];hits:number;tested:number};
const individual:Metric[]=[],pairs:PairMetric[]=[],subsetRows:SubsetMetric[]=[];
const outcomes:AdaptiveProposalOutcome[]=[];
for(let sampleIndex=0;sampleIndex<indices.length;sampleIndex++){
 const i=indices[sampleIndex],target=draws[i],pending:AdaptiveProposalOutcome[]=[];
 const phase=(Object.keys(phases) as Phase[]).find(k=>sampleIndex>=phases[k].start&&sampleIndex<phases[k].end)!;
 for(const p of [1,2,3,4] as Pos[]){
  const history=draws.slice(0,i).map(d=>d.digits[p]);
  const selection=buildAdaptiveSelection(history,p,poolSize,[budget],{beforeDrawId:target.drawId,outcomes});
  const proposalMap=new Map(selection.proposals.map(x=>[x.kind,x.ranking.map(y=>y.digit)]));
  const consensus=proposalMap.get("pool-consensus")??ds;
  const continuity=proposalMap.get("continuity")??consensus;
  const transition=proposalMap.get("transition")??consensus;
  const adaptive=proposalMap.get("adaptive")??consensus;
  const equilibrium=proposalMap.get("equilibrium")??consensus;
  const comp=complementary(selection.base.pools,consensus);
  const meta=selection.metaBudgets.find(x=>x.size===budget)?.meta;
  const scores=Array(10).fill(0);
  if(meta)for(const kind of PROPOSAL_KINDS)(proposalMap.get(kind)??consensus).forEach((d,j)=>scores[d]+=meta.weights[kind]*(10-j));
  const mixture=meta?rank(scores):borda([adaptive,consensus]);
  const rankings:Record<Strategy,Digit[]>={consensus,continuity,transition,adaptive,equilibrium,complementary:comp,mixture};
  const actual=target.digits[p],top=Object.fromEntries(names.map(n=>[n,rankings[n].slice(0,budget)])) as Record<Strategy,Digit[]>;
  const baselineHit=top.consensus.includes(actual);
  for(const kind of PROPOSAL_KINDS){const key=kind==="pool-consensus"?"consensus":kind as Strategy;pending.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:selection.context.regime,kind,hit:top[key].includes(actual),baselineHit});}
  for(const strategy of names){
   const otherUnion=new Set(names.filter(n=>n!==strategy).flatMap(n=>top[n]));
   const row=individual.find(x=>x.phase===phase&&x.position===p+1&&x.strategy===strategy)??{phase,position:p+1,strategy,hits:0,candidateUnique:0,exclusiveWinningHits:0,tested:0};
   row.tested++;if(top[strategy].includes(actual))row.hits++;row.candidateUnique+=top[strategy].filter(d=>!otherUnion.has(d)).length;
   if(top[strategy].includes(actual)&&!otherUnion.has(actual))row.exclusiveWinningHits++;
   if(!individual.includes(row))individual.push(row);
  }
  for(let a=0;a<names.length;a++)for(let b=a+1;b<names.length;b++){
   const x=new Set(top[names[a]]),y=new Set(top[names[b]]),intersection=[...x].filter(d=>y.has(d)).length,union=new Set([...x,...y]).size;
   const row=pairs.find(r=>r.phase===phase&&r.position===p+1&&r.a===names[a]&&r.b===names[b])??{phase,position:p+1,a:names[a],b:names[b],overlap:0,jaccard:0,unionHits:0,tested:0};
   row.overlap+=intersection;row.jaccard+=union?intersection/union:0;row.unionHits+=Number(x.has(actual)||y.has(actual));row.tested++;
   if(!pairs.includes(row))pairs.push(row);
  }
  for(const subset of subsets([...names])){
   const chosen=borda(subset.map(n=>rankings[n])).slice(0,budget);
   const key=subset.join("+");
   const row=subsetRows.find(r=>r.phase===phase&&r.position===p+1&&r.strategies.join("+")===key)??{phase,position:p+1,strategies:subset,hits:0,tested:0};
   row.tested++;if(chosen.includes(actual))row.hits++;
   if(!subsetRows.includes(row))subsetRows.push(row);
  }
 }
 outcomes.push(...pending);
}
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const summarize=(phase:Phase)=>({phase,from:draws[indices[phases[phase].start]].drawId,to:draws[indices[phases[phase].end-1]].drawId,draws:phases[phase].end-phases[phase].start});
const individualOut=individual.map(x=>({...x,hitRate:x.hits/x.tested,uniqueCandidateRate:x.candidateUnique/(x.tested*budget),exclusiveHitRate:x.exclusiveWinningHits/x.tested}));
const pairOut=pairs.map(x=>({...x,meanOverlap:x.overlap/x.tested,meanJaccard:x.jaccard/x.tested,unionHitRate:x.unionHits/x.tested}));
const subsetOut=subsetRows.map(x=>({...x,rate:x.hits/x.tested,labels:x.strategies.map(n=>labels[n])}));
const sha=createHash("sha256").update(csv).digest("hex");
const output={method:"tris-v23-strategy-contribution-complementarity-v1",branch:"research-core-v1",datasetSha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],sampledTargets:indices.length,sampleRange:[draws[indices[0]].drawId,draws[indices.at(-1)!].drawId],minTrain,poolSize,budget,phases:(Object.keys(phases) as Phase[]).map(summarize),individual:individualOut,pairs:pairOut,subsets:subsetOut,protocol:["R1 Motores queda fija; diagnóstico independiente por posición R2-R5.","Siete rankings deterministas: Consenso, Continuidad, Transición, Adaptativa, Equilibrio, Complementaria y Mezcla.","Mismo histórico, mismos objetivos, pool base 3 y presupuesto Top5 para todas las estrategias.","Walk-forward estricto: los outcomes meta-adaptativos se incorporan después de evaluar el sorteo completo.","Muestra cronológica determinista; 60% discovery, 20% validation y 20% holdout.","Contribución exclusiva: acierto de una estrategia cuando ninguna de las otras seis incluye el dígito ganador en su Top5.","Candidato único: cantidad de dígitos del Top5 de una estrategia ausentes en los Top5 de las otras seis.","Solapamiento de pares: intersección media y Jaccard medio entre sus Top5; uniónHit mide si cualquiera de las dos cubre al ganador.","Borda igualitaria para comparar subconjuntos de una, dos o tres estrategias; desempate por dígito ascendente.","Discovery y validation son las únicas fases permitidas para proponer una futura V2.3. Holdout se reporta una sola vez como evaluación final, sin seleccionar ni ajustar.","Métrica de cobertura del dígito ganador; no es probabilidad calibrada, predicción garantizada ni probabilidad de premio."]};
const dir=resolve("reports/v2-3-complementarity");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const linesMd=["# TRIS V2.3 · contribución y complementariedad","","- Rama: research-core-v1","- Histórico: "+draws.length+" sorteos (#"+output.range[0]+"–#"+output.range[1]+")","- Objetivos muestreados: "+indices.length+" (#"+output.sampleRange[0]+"–#"+output.sampleRange[1]+")","- SHA-256: "+sha,"- R1 Motores fija; R2–R5; pool 3; Top5.","",...output.phases.flatMap(ph=>{const s=ph.phase as Phase;const rows=individualOut.filter(x=>x.phase===s);return["## "+s+" · #"+ph.from+"–#"+ph.to+" ("+ph.draws+" sorteos)","","| Pos. | Estrategia | Aciertos Top5 | Candidatos únicos / 5 | Aciertos exclusivos |","|---:|---|---:|---:|---:|",...rows.sort((a,b)=>a.position-b.position||b.hitRate-a.hitRate).map(x=>"| R"+x.position+" | "+labels[x.strategy]+" | "+x.hits+"/"+x.tested+" ("+pct(x.hitRate)+") | "+x.candidateUnique+"/"+(x.tested*budget)+" ("+pct(x.uniqueCandidateRate)+") | "+x.exclusiveWinningHits+"/"+x.tested+" ("+pct(x.exclusiveHitRate)+") |"),""]}),"## Solapamiento entre pares","","Promedio por sorteo de los cinco candidatos.","","| Fase | Pos. | Par | Intersección | Jaccard | Cobertura unión |","|---|---:|---|---:|---:|---:|",...pairOut.filter(x=>x.phase==="discovery").sort((a,b)=>a.position-b.position||b.meanJaccard-a.meanJaccard).map(x=>"| "+x.phase+" | R"+x.position+" | "+labels[x.a]+" + "+labels[x.b]+" | "+x.meanOverlap.toFixed(2)+"/5 | "+pct(x.meanJaccard)+" | "+pct(x.unionHitRate)+" |"),"","## Mejores subconjuntos Borda por fase","","| Fase | Pos. | Estrategias | Aciertos | Cobertura |","|---|---:|---|---:|---:|",...subsetOut.sort((a,b)=>a.phase.localeCompare(b.phase)||a.position-b.position||b.rate-a.rate).filter((x,i,a)=>i===0||x.phase!==a[i-1].phase||x.position!==a[i-1].position).map(x=>"| "+x.phase+" | R"+x.position+" | "+x.labels.join(" + ")+" | "+x.hits+"/"+x.tested+" | "+pct(x.rate)+" |"),"","## Protocolo",...output.protocol.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),linesMd);
console.log(JSON.stringify({drawCount:draws.length,range:output.range,sampledTargets:indices.length,sha256:sha,phases:output.phases,discoveryTop:individualOut.filter(x=>x.phase==="discovery").sort((a,b)=>a.position-b.position||b.hitRate-a.hitRate).filter((x,i,a)=>i===0||x.position!==a[i-1].position).map(x=>({position:x.position,strategy:labels[x.strategy],hits:x.hits,tested:x.tested,rate:x.hitRate,uniqueCandidates:x.candidateUnique,exclusiveHits:x.exclusiveWinningHits}))},null,2));
