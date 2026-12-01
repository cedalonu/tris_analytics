import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { buildAdaptiveSelection } from "../src/research/adaptive-selection-engine";
import { PROPOSAL_KINDS, type AdaptiveProposalOutcome } from "../src/research/adaptive-proposal-meta-selector";
import type { Digit, Pos } from "../src/research-core";

type Draw = { drawId:number; digits:Digit[] };
const file=process.argv[2]??"data/canonical/Tris.csv";
const csv=await readFile(resolve(file),"utf8");
const lines=csv.replace(/^\\uFEFF/,"").trim().split(/\\r?\\n/);
const header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(s:string)=>header.indexOf(s);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0)) throw Error("CSV requiere CONCURSO y R1-R5.");
const draws:Draw[]=lines.map((line,i)=>{const c=line.split(","),drawId=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Fila inválida "+(i+2));return {drawId,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId)throw Error("Concurso duplicado");if(draws[i].drawId!==draws[i-1].drawId+1)throw Error("Hueco cronológico en "+draws[i].drawId);}
const minTrain=Number(process.env.TRIS_V2_OPT_MIN_TRAIN??150),poolSize=3,budget=5;
if(draws.length-minTrain<30)throw Error("Histórico insuficiente.");
const eligible=Array.from({length:draws.length-minTrain},(_,k)=>minTrain+k);
const sampleLimit=Math.max(30,Number(process.env.TRIS_V2_OPT_SAMPLE_LIMIT??150));
const targetIndices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,k)=>eligible[Math.floor(k*(eligible.length-1)/(sampleLimit-1))]);
const discEnd=Math.floor(targetIndices.length*.6),valEnd=Math.floor(targetIndices.length*.8);
const phases=[{name:"discovery",start:0,end:discEnd},{name:"validation",start:discEnd,end:valEnd},{name:"holdout",start:valEnd,end:targetIndices.length}];
const configs:Record<number,string[]>={2:["consensus","transition","continuity"],3:["consensus","adaptive","mixture"],4:["consensus","continuity","complementary"],5:["equilibrium","consensus","transition"]};
const labels:Record<string,string>={consensus:"Consenso",transition:"Transición",continuity:"Continuidad",adaptive:"Adaptativa",mixture:"Mezcla",complementary:"Complementaria",equilibrium:"Equilibrio"};
const subsets=(a:string[])=>{const out:string[][]=[];for(let mask=1;mask<(1<<a.length);mask++)out.push(a.filter((_,i)=>mask&(1<<i)));return out;};
const ds=Array.from({length:10},(_,i)=>i as Digit);
const rank=(s:number[])=>ds.map(d=>({d,s:s[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
const borda=(rs:Digit[][])=>{const s=Array(10).fill(0);rs.forEach(r=>r.forEach((d,i)=>s[d]+=10-i));return rank(s);};
function complementary(pools:Record<string,Digit[]>,cons:Digit[]){
 const ids=Object.keys(pools).sort(),top=cons.slice(0,3);
 const votes=ds.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const div=ds.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sim=top.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let x=0;a.forEach(id=>{if(b.has(id))x++;});const u=new Set([...a,...b]);return u.size?x/u.size:0;});return sim.length?1-sim.reduce((x,y)=>x+y,0)/sim.length:1;});
 const vr=rank(votes),dr=rank(div),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);
 return rank(ds.map(d=>.7*v[d]+.3*q[d]));
}
const results:{phase:string;position:number;subset:string[];hits:number;tested:number}[]=[];
const outcomes:AdaptiveProposalOutcome[]=[];
const contributions:{phase:string;position:number;strategy:string;hit:number;exclusive:number;tested:number}[]=[];
for(let sampleIndex=0;sampleIndex<targetIndices.length;sampleIndex++){
 const i=targetIndices[sampleIndex],target=draws[i],pending:AdaptiveProposalOutcome[]=[];
 for(const p of [1,2,3,4] as Pos[]){
  const hist=draws.slice(0,i).map(d=>d.digits[p]);
  const sel=buildAdaptiveSelection(hist,p,poolSize,[budget],{beforeDrawId:target.drawId,outcomes});
  const by=new Map(sel.proposals.map(x=>[x.kind,x.ranking.map(y=>y.digit)]));
  const cons=by.get("pool-consensus")??ds,cont=by.get("continuity")??cons,trans=by.get("transition")??cons,adapt=by.get("adaptive")??cons,equil=by.get("equilibrium")??cons;
  const comp=complementary(sel.base.pools,cons);
  const meta=sel.metaBudgets.find(x=>x.size===budget)?.meta;
  const ms=Array(10).fill(0);
  if(meta)for(const k of PROPOSAL_KINDS)(by.get(k)??cons).forEach((d,j)=>ms[d]+=meta.weights[k]*(10-j));
  const mix=meta?rank(ms):borda([adapt,cons]);
  const rs:Record<string,Digit[]>={consensus:cons,continuity:cont,transition:trans,adaptive:adapt,equilibrium:equil,complementary:comp,mixture:mix};
  const actual=target.digits[p],baseline=cons.slice(0,budget).includes(actual);
  for(const kind of PROPOSAL_KINDS){const key=kind==="pool-consensus"?"consensus":kind;pending.push({targetDrawId:target.drawId,position:p,poolSize,budget,regime:sel.context.regime,kind,hit:rs[key].slice(0,budget).includes(actual),baselineHit:baseline});}
  const phase=phases.find(x=>sampleIndex>=x.start&&sampleIndex<x.end)!.name;
  const opts=configs[p+1];
  for(const subset of subsets(opts)){const chosen=borda(subset.map(k=>rs[k])).slice(0,budget);let row=results.find(x=>x.phase===phase&&x.position===p+1&&x.subset.join("+")===subset.join("+"));if(!row){row={phase,position:p+1,subset,hits:0,tested:0};results.push(row);}row.tested++;if(chosen.includes(actual))row.hits++;}
  for(const name of opts){const others=opts.filter(x=>x!==name),own=rs[name].slice(0,budget),union=new Set(others.flatMap(x=>rs[x].slice(0,budget)));let row=contributions.find(x=>x.phase===phase&&x.position===p+1&&x.strategy===name);if(!row){row={phase,position:p+1,strategy:name,hit:0,exclusive:0,tested:0};contributions.push(row);}row.tested++;if(own.includes(actual))row.hit++;if(own.some(d=>!union.has(d)))row.exclusive++;}
 }
 outcomes.push(...pending);
}
const summary=phases.map(ph=>({phase:ph.name,from:draws[targetIndices[ph.start]].drawId,to:draws[targetIndices[ph.end-1]].drawId,draws:ph.end-ph.start,results:results.filter(x=>x.phase===ph.name).map(x=>({...x,rate:x.hits/x.tested,labels:x.subset.map(k=>labels[k])})).sort((a,b)=>a.position-b.position||b.rate-a.rate||a.subset.length-b.subset.length)}));
const sha=createHash("sha256").update(csv).digest("hex");
const output={method:"v2-self-optimization-subset-ablation-v1",branch:"research-core-v1",sha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],sampledTargets:targetIndices.length,sampleRange:[draws[targetIndices[0]].drawId,draws[targetIndices.at(-1)!].drawId],minTrain,poolSize,budget,fixed:"R1 Motores; R2-R5 subset ablation",phases:summary,contributions:contributions.map(x=>({...x,hitRate:x.hit/x.tested,exclusiveRate:x.exclusive/x.tested})),protocol:["Walk-forward estricto: cada objetivo usa solo sorteos anteriores.","Discovery 60%, validation 20%, holdout 20%; holdout no se utiliza para seleccionar ni ajustar.","R1 Motores queda fija. R2-R5 prueban estrategias individuales, parejas y combinación triple.","Combinación por Borda igualitaria; cinco candidatos por posición; pool base 3.","Mezcla meta-adaptativa recibe solo outcomes de sorteos anteriores.","Métrica: inclusión del dígito ganador en cinco candidatos; no es probabilidad calibrada ni premio."]};
const dir=resolve("reports/v2-self-optimization");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const md=["# TRIS V2 · optimización interna por subconjuntos","","- Rama: research-core-v1","- Histórico total: "+draws.length+" (#"+output.range[0]+"–#"+output.range[1]+")","- Objetivos muestreados: "+targetIndices.length+" (#"+output.sampleRange[0]+"–#"+output.sampleRange[1]+")","- SHA-256: "+sha,"- R1 fija: Motores; pool base 3; cinco candidatos.","",...summary.flatMap(s=>["## "+s.phase+" · #"+s.from+"–#"+s.to+" ("+s.draws+" sorteos)","","| Pos. | Estrategias | Aciertos | n | Cobertura |","|---|---|---:|---:|---:|",...s.results.map(r=>"| R"+r.position+" | "+r.labels.join(" + ")+" | "+r.hits+" | "+r.tested+" | "+pct(r.rate)+" |"),""]),"## Contribución individual","","| Fase | Pos. | Estrategia | Hit individual | Aporta candidatos exclusivos |","|---|---:|---|---:|---:|",...output.contributions.map(x=>"| "+x.phase+" | R"+x.position+" | "+labels[x.strategy]+" | "+pct(x.hitRate)+" | "+pct(x.exclusiveRate)+" |"),"","## Protocolo",...output.protocol.map(x=>"- "+x)].join("\\n")+"\\n";
await writeFile(resolve(dir,"latest.md"),md);
console.log(JSON.stringify({drawCount:draws.length,range:output.range,sha256:sha,phases:summary.map(x=>({phase:x.phase,from:x.from,to:x.to,draws:x.draws})),discoveryLeaders:summary[0].results.filter(x=>x.phase==="discovery").filter((x,i,a)=>i===0||a[i-1].position!==x.position).map(x=>({position:x.position,strategies:x.labels,hits:x.hits,tested:x.tested,rate:x.rate}))},null,2));
