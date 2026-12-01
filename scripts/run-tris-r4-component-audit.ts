#!/usr/bin/env tsx
/** Diagnostic walk-forward audit of R4 Continuity and Complementary components. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import type {Digit} from "../src/research-core";
type Draw={drawId:number;digits:Digit[]};
const csv=await readFile(resolve(process.argv[2]??"data/canonical/Tris.csv"),"utf8");
const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(n:string)=>header.indexOf(n);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw Error("CSV requires CONCURSO and R1-R5.");
const draws:Draw[]=lines.map(line=>{const c=line.split(","),id=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(id)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Invalid row");return{drawId:id,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId)throw Error("Duplicate draw ID");if(draws[i].drawId!==draws[i-1].drawId+1)throw Error("Chronological gap at "+draws[i].drawId);}
const minTrain=150,eligible=draws.slice(minTrain),sampleLimit=500;
const indices=eligible.length<=sampleLimit?eligible.map((_,i)=>minTrain+i):Array.from({length:sampleLimit},(_,i)=>minTrain+Math.floor(i*(eligible.length-1)/(sampleLimit-1)));
const targets=indices.map(i=>draws[i]),vEnd=Math.floor(targets.length*.8);
const phases=[{name:"discovery",start:0,end:Math.floor(targets.length*.6)},{name:"validation",start:Math.floor(targets.length*.6),end:vEnd},{name:"holdout",start:vEnd,end:targets.length}];
const digits=Array.from({length:10},(_,i)=>i as Digit);
const rank=(scores:number[])=>digits.map(d=>({d,s:scores[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
function complementary(pools:Record<string,Digit[]>,cons:Digit[],voteWeight:number){
 const ids=Object.keys(pools).sort(),top=cons.slice(0,3),votes=digits.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const diversity=digits.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sims=top.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let n=0;a.forEach(k=>{if(b.has(k))n++;});const u=new Set([...a,...b]);return u.size?n/u.size:0;});return sims.length?1-sims.reduce((sum,x)=>sum+x,0)/sims.length:1;});
 const vr=rank(votes),dr=rank(diversity),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);
 return rank(digits.map(d=>voteWeight*v[d]+(1-voteWeight)*q[d]));
}
type Row={drawId:number;winner:Digit;pools:Record<string,boolean>;continuity:Digit[];consensus:Digit[];comp:Digit[];v4:Digit[];overlap:number;};
const rows:Row[]=[];
for(let t=0;t<targets.length;t++){
 const history=draws.slice(0,indices[t]).map(x=>x.digits[3]),target=targets[t],sel=buildAdaptiveSelection(history,3,3,[5]);
 const continuity=sel.proposals.find(p=>p.kind==="continuity")!.ranking.map(x=>x.digit);
 const consensus=sel.proposals.find(p=>p.kind==="pool-consensus")!.ranking.map(x=>x.digit);
 const pools=sel.base.pools,comp=complementary(pools,consensus,.7);
 const v4=rank(digits.map(d=>.5*(10-continuity.indexOf(d))+.5*(10-comp.indexOf(d)))).slice(0,5);
 const overlap=continuity.slice(0,5).filter(d=>comp.slice(0,5).includes(d)).length;
 rows.push({drawId:target.drawId,winner:target.digits[3],pools:Object.fromEntries(Object.entries(pools).map(([id,p])=>[id,p.includes(target.digits[3])])),continuity,consensus,comp,v4,overlap});
}
const summary=(subset:Row[])=>{
 const hit=(pick:(r:Row)=>Digit[])=>subset.filter(r=>pick(r).includes(r.winner)).length;
 const poolMetrics=Object.keys(rows[0].pools).map(id=>({id,hits:subset.filter(r=>r.pools[id]).length,tested:subset.length,rate:subset.length?subset.filter(r=>r.pools[id]).length/subset.length:0})).sort((a,b)=>b.rate-a.rate);
 const methods=[{id:"Continuity",pick:(r:Row)=>r.continuity.slice(0,5)},{id:"Pool consensus (14)",pick:(r:Row)=>r.consensus.slice(0,5)},{id:"Complementary 70/30",pick:(r:Row)=>r.comp.slice(0,5)},{id:"V4 current aggregation",pick:(r:Row)=>r.v4}].map(m=>({id:m.id,hits:hit(m.pick),tested:subset.length,rate:subset.length?hit(m.pick)/subset.length:0}));
 return{methods,poolMetrics,meanTop5Overlap:subset.length?subset.reduce((s,r)=>s+r.overlap,0)/subset.length:0};
};
const phaseResults=phases.map(p=>({phase:p.name,from:targets[p.start].drawId,to:targets[p.end-1].drawId,count:p.end-p.start,summary:summary(rows.slice(p.start,p.end))}));
const hold=rows.slice(vEnd),blocks=Array.from({length:5},(_,i)=>{const start=Math.floor(i*hold.length/5),end=Math.floor((i+1)*hold.length/5),b=hold.slice(start,end);return{block:i+1,from:b[0]?.drawId,to:b.at(-1)?.drawId,count:b.length,summary:summary(b)};});
const sha=createHash("sha256").update(csv).digest("hex");
const output={experiment:"R4 component audit v1",datasetSha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],targetCount:targets.length,phases:phaseResults,holdoutBlocks:blocks,notes:["Strict chronological walk-forward using only prior draws.","Separate coverage for individual 14 pools, Continuity, pool consensus and Complementary.","Top-5 coverage is descriptive, not calibrated probability.","Diagnostic only; V4 is unchanged."]};
const dir=resolve("reports/r4-component-audit");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const md:string[]=["# R4 Component Audit · Continuity + Complementary","","Draw history: "+draws.length+" (#"+draws[0].drawId+"–#"+draws.at(-1)!.drawId+")","Dataset SHA-256: "+sha,"Sample: "+targets.length+" targets; discovery 60%, validation 20%, holdout 20%","","## Phase results"];
for(const p of phaseResults){md.push("### "+p.phase+" (#"+p.from+"–#"+p.to+", n="+p.count+" )","","| Method | Hits | Top-5 coverage |","|---|---:|---:|");for(const m of p.summary.methods)md.push("| "+m.id+" | "+m.hits+"/"+m.tested+" | "+pct(m.rate)+" |");md.push("","| Individual pool | Hits | Top-5 coverage |","|---|---:|---:|");for(const m of p.summary.poolMetrics)md.push("| "+m.id+" | "+m.hits+"/"+m.tested+" | "+pct(m.rate)+" |");md.push("Mean Continuity/Complementary Top-5 overlap: "+p.summary.meanTop5Overlap.toFixed(2)+" digits","");}
md.push("## Holdout stability blocks","","| Block | Range | Continuity | Complementary | V4 |","|---|---|---:|---:|---:|");
for(const b of blocks)md.push("| "+b.block+" | #"+b.from+"–#"+b.to+" (n="+b.count+") | "+pct(b.summary.methods.find(m=>m.id==="Continuity")!.rate)+" | "+pct(b.summary.methods.find(m=>m.id==="Complementary 70/30")!.rate)+" | "+pct(b.summary.methods.find(m=>m.id==="V4 current aggregation")!.rate)+" |");
md.push("","## Interpretation","Pool coverage is reported separately from ranking-overlay coverage. Complementary diversity is structural ranking information, not an independent probability source. Holdout block results are descriptive and not used for tuning. This audit does not promote any replacement for V4.","");
await writeFile(resolve(dir,"latest.md"),md.join("\n"));console.log(md.join("\n"));
