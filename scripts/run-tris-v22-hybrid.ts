import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { buildAdaptiveSelection } from "../src/research/adaptive-selection-engine";
import { PROPOSAL_KINDS, type AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw={drawId:number;digits:Digit[]};
const csv=await readFile(resolve(process.argv[2]??"data/canonical/Tris.csv"),"utf8");
const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(s:string)=>header.indexOf(s);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw Error("CSV requiere CONCURSO y R1-R5.");
const draws:Draw[]=lines.map((line,i)=>{const c=line.split(","),drawId=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Fila inválida "+(i+2));return{drawId,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId)throw Error("Concurso duplicado");if(draws[i].drawId!==draws[i-1].drawId+1)throw Error("Hueco cronológico en "+draws[i].drawId);}
const minTrain=Number(process.env.TRIS_V22_MIN_TRAIN??150),sampleLimit=Math.max(60,Number(process.env.TRIS_V22_SAMPLE_LIMIT??210)),poolSize=3,budget=5;
if(draws.length-minTrain<60)throw Error("Histórico insuficiente para tres fases.");
const eligible=Array.from({length:draws.length-minTrain},(_,k)=>minTrain+k);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,k)=>eligible[Math.floor(k*(eligible.length-1)/(sampleLimit-1))]);
const dEnd=Math.floor(indices.length*.6),vEnd=Math.floor(indices.length*.8);
const phases=[{name:"discovery",start:0,end:dEnd},{name:"validation",start:dEnd,end:vEnd},{name:"holdout",start:vEnd,end:indices.length}];
const configs:Record<number,{v22:string[];v2:string[]}>={2:{v22:["transition","continuity"],v2:["consensus","transition","continuity"]},3:{v22:["adaptive","mixture"],v2:["consensus","adaptive","mixture"]},4:{v22:["complementary","continuity"],v2:["consensus","continuity","complementary"]},5:{v22:["consensus","equilibrium"],v2:["equilibrium","consensus","transition"]}};
const labels:Record<string,string>={consensus:"Consenso",transition:"Transición",continuity:"Continuidad",adaptive:"Adaptativa",mixture:"Mezcla",complementary:"Complementaria",equilibrium:"Equilibrio"};
const ds=Array.from({length:10},(_,i)=>i as Digit);
const rank=(s:number[])=>ds.map(d=>({d,s:s[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
const borda=(rs:Digit[][])=>{const s=Array(10).fill(0);rs.forEach(r=>r.forEach((d,i)=>s[d]+=10-i));return rank(s);};
function complementary(pools:Record<string,Digit[]>,cons:Digit[]){const ids=Object.keys(pools).sort(),top=cons.slice(0,3),votes=ds.map(d=>ids.filter(id=>pools[id].includes(d)).length),div=ds.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sim=top.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let x=0;a.forEach(id=>{if(b.has(id))x++;});const u=new Set([...a,...b]);return u.size?x/u.size:0;});return sim.length?1-sim.reduce((x,y)=>x+y,0)/sim.length:1;});const vr=rank(votes),dr=rank(div),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);return rank(ds.map(d=>.7*v[d]+.3*q[d]));}
const rows:{phase:string;position:number;version:string;strategies:string[];hits:number;tested:number}[]=[];
const outcomes:AdaptiveProposalOutcome[]=[];
for(let sampleIndex=0;sampleIndex<indices.length;sampleIndex++){
 const i=indices[sampleIndex],target=draws[i],pending:AdaptiveProposalOutcome[]=[];
 for(const p of [1,2,3,4] as Pos[]){
  const hist=draws.slice(0,i).map(d=>d.digits[p]);
  const sel=buildAdaptiveSelection(hist,p,poolSize,[budget],{beforeDrawId:target.drawId,outcomes});
  const by=new Map(sel.proposals.map(x=>[x.kind,x.ranking.map(y=>y.digit)]));
  const cons=by.get("pool-consensus")??ds,cont=by.get("continuity")??cons,trans=by.get("transition")??cons,adapt=by.get("adaptive")??cons,equil=by.get("equilibrium")??cons;
  const comp=complementary(sel.base.pools,cons),meta=sel.metaBudgets.find(x=>x.size===budget)?.meta,ms=Array(10).fill(0);
  if(meta)for(const k of PROPOSAL_KINDS)(by.get(k)??cons).forEach((d,j)=>ms[d]+=meta.weights[k]*(10-j));
  const mix=meta?rank(ms):borda([adapt,cons]);
  const rankings:Record<string,Digit[]>={consensus:cons,continuity:cont,transition:trans,adaptive:adapt,equilibrium:equil,complementary:comp,mixture:mix};
  const actual=target.digits[p],baseline=cons.slice(0,budget).includes(actual);
  for(const kind of PROPOSAL_KINDS){const key=kind==="pool-consensus"?"consensus":kind;pending.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:sel.context.regime,kind,hit:rankings[key].slice(0,budget).includes(actual),baselineHit:baseline});}
  const phase=phases.find(x=>sampleIndex>=x.start&&sampleIndex<x.end)!.name;
  for(const version of ["v2","v22"]){const strategies=configs[p+1][version];const chosen=borda(strategies.map(k=>rankings[k])).slice(0,budget);let row=rows.find(x=>x.phase===phase&&x.position===p+1&&x.version===version);if(!row){row={phase,position:p+1,version,strategies,hits:0,tested:0};rows.push(row);}row.tested++;if(chosen.includes(actual))row.hits++;}
 }
 outcomes.push(...pending);
}
const summary=phases.map(ph=>({phase:ph.name,from:draws[indices[ph.start]].drawId,to:draws[indices[ph.end-1]].drawId,draws:ph.end-ph.start,results:rows.filter(x=>x.phase===ph.name).map(x=>({...x,rate:x.hits/x.tested}))}));
const sha=createHash("sha256").update(csv).digest("hex");
const output={method:"tris-v22-predeclared-hybrid-walk-forward-v1",branch:"research-core-v1",datasetSha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],sampledTargets:indices.length,sampleRange:[draws[indices[0]].drawId,draws[indices.at(-1)!].drawId],minTrain,poolSize,budget,phases:summary,configs,protocol:["R1 Motores se mantiene fija y fuera de esta comparación; R2-R5 se evalúan por separado.","V2.2 predeclarada: R2 Transición+Continuidad; R3 Adaptativa+Mezcla; R4 Complementaria+Continuidad; R5 Consenso+Equilibrio.","Comparador V2: configuración triple previamente fijada. Mismo histórico, objetivos, pool y presupuesto.","Walk-forward estricto: cada objetivo recibe solo sorteos anteriores; outcomes se agregan después de evaluar las cuatro posiciones.","Muestra determinista de hasta 210 objetivos; división cronológica 60% discovery, 20% validation, 20% holdout.","No se seleccionan pesos con validation ni holdout. Holdout es evaluación final de las dos configuraciones predeclaradas.","Métrica: inclusión del dígito ganador entre cinco candidatos por posición; no es probabilidad calibrada ni premio."]};
const dir=resolve("reports/v2-2-hybrid");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const md=["# TRIS V2.2 · evaluación híbrida predeclarada","","- Rama: research-core-v1","- Histórico: "+draws.length+" concursos (#"+output.range[0]+"–#"+output.range[1]+")","- Objetivos: "+indices.length+" (#"+output.sampleRange[0]+"–#"+output.sampleRange[1]+")","- Dataset SHA-256: "+sha,"- R1 Motores fija; comparación R2–R5; pool base 3; cinco candidatos.","",...summary.flatMap(s=>["## "+s.phase+" · #"+s.from+"–#"+s.to+" ("+s.draws+" objetivos)","","| Pos. | Versión | Estrategias | Aciertos | n | Cobertura |","|---|---|---|---:|---:|---:|",...s.results.sort((a,b)=>a.position-b.position||a.version.localeCompare(b.version)).map(r=>"| R"+r.position+" | "+r.version.toUpperCase()+" | "+r.strategies.map(k=>labels[k]).join(" + ")+" | "+r.hits+" | "+r.tested+" | "+pct(r.rate)+" |"),""]), "## Protocolo",...output.protocol.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),md);
console.log(JSON.stringify({drawCount:draws.length,range:output.range,sha256:sha,sampledTargets:indices.length,phases:summary.map(x=>({phase:x.phase,from:x.from,to:x.to,draws:x.draws})),totals:summary.map(s=>({phase:s.phase,versions:Object.fromEntries(["v2","v22"].map(v=>[v,{hits:s.results.filter(r=>r.version===v).reduce((a,r)=>a+r.hits,0),tested:s.results.filter(r=>r.version===v).reduce((a,r)=>a+r.tested,0)}]))}))},null,2));
