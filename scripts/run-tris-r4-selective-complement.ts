#!/usr/bin/env tsx
/** R4 selective complement experiment: Complementary may only add digits outside Continuity Top-5. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import type {Digit} from "../src/research-core";
type Draw={drawId:number;digits:Digit[]};
const csv=await readFile(resolve(process.argv[2]??"data/canonical/Tris.csv"),"utf8");
const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(n:string)=>header.indexOf(n);if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw Error("CSV requires CONCURSO and R1-R5.");
const draws:Draw[]=lines.map((line,i)=>{const c=line.split(","),id=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(id)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Bad row "+(i+2));return{drawId:id,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId||draws[i].drawId!==draws[i-1].drawId+1)throw Error("Duplicate/gap at "+draws[i].drawId);}
const minTrain=150,eligible=draws.slice(minTrain),limit=500,indices=eligible.length<=limit?eligible.map((_,i)=>minTrain+i):Array.from({length:limit},(_,i)=>minTrain+Math.floor(i*(eligible.length-1)/(limit-1)));
const targets=indices.map(i=>draws[i]),dEnd=Math.floor(targets.length*.6),vEnd=Math.floor(targets.length*.8);
const phases=[{id:"discovery",a:0,b:dEnd},{id:"validation",a:dEnd,b:vEnd},{id:"holdout",a:vEnd,b:targets.length}];
const digits=Array.from({length:10},(_,i)=>i as Digit),rank=(s:number[])=>digits.map(d=>({d,s:s[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
function complementary(pools:Record<string,Digit[]>,cons:Digit[],voteWeight=.7){const ids=Object.keys(pools).sort(),anchors=cons.slice(0,3),votes=digits.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const div=digits.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sims=anchors.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let n=0;a.forEach(k=>{if(b.has(k))n++;});const u=new Set([...a,...b]);return u.size?n/u.size:0;});return sims.length?1-sims.reduce((s,x)=>s+x,0)/sims.length:1;});
 const vr=rank(votes),dr=rank(div),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);return rank(digits.map(d=>voteWeight*v[d]+(1-voteWeight)*q[d]));}
type Row={draw:number;actual:Digit;continuity:Digit[];comp:Digit[];v4:Digit[];selective:Record<string,Digit[]>};
const ks=[1,2,3,4],rows:Row[]=[];
for(let t=0;t<targets.length;t++){const history=draws.slice(0,indices[t]).map(x=>x.digits[3]),target=targets[t],s=buildAdaptiveSelection(history,3,3,[5]),continuity=s.proposals.find(p=>p.kind==="continuity")!.ranking.map(x=>x.digit),cons=s.proposals.find(p=>p.kind==="pool-consensus")!.ranking.map(x=>x.digit),comp=complementary(s.base.pools,cons,.7);
 const v4=rank(digits.map(d=>.5*(10-continuity.indexOf(d))+.5*(10-comp.indexOf(d)))).slice(0,5),selective:Record<string,Digit[]>={};
 for(const k of ks){const cAdd=comp.filter(d=>!continuity.slice(0,5).includes(d)).slice(0,k);const keep=continuity.slice(0,5-k);selective["add"+k]=[...keep,...cAdd];}
 rows.push({draw:target.drawId,actual:target.digits[3],continuity,comp,v4,selective});}
const metric=(method:(r:Row)=>Digit[],subset:Row[])=>{const h=subset.filter(r=>method(r).includes(r.actual)).length;return{hits:h,n:subset.length,rate:subset.length?h/subset.length:0};};
const base=(r:Row)=>r.v4,control=(r:Row)=>r.continuity.slice(0,5),methods=[{id:"continuity-only",pick:control},{id:"V4",pick:base},...ks.map(k=>({id:"continuity-plus-"+k+"-unique-complement",pick:(r:Row)=>r.selective["add"+k]}))];
const phaseReports=phases.map(p=>{const subset=rows.slice(p.a,p.b),baseline=metric(base,subset);return{phase:p.id,from:targets[p.a].drawId,to:targets[p.b-1].drawId,n:subset.length,baseline,methods:methods.map(m=>({id:m.id,...metric(m.pick,subset),deltaVsV4PP:100*(metric(m.pick,subset).rate-baseline.rate)}))};});
const discovery=phaseReports[0],validation=phaseReports[1],candidateIds=methods.slice(2).map(m=>m.id);
const chosen=validation.methods.filter(m=>candidateIds.includes(m.id)).sort((a,b)=>b.rate-a.rate||a.id.localeCompare(b.id))[0];
const holdout=phaseReports[2],frozen=holdout.methods.find(m=>m.id===chosen.id)!;
const sha=createHash("sha256").update(csv).digest("hex"),out={experiment:"R4 selective unique complement",datasetSha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],targetCount:targets.length,targetRange:[targets[0].drawId,targets.at(-1)!.drawId],phases:phaseReports,selectedOnValidation:chosen.id,holdoutFrozenCandidate:frozen,notes:["Complementary is restricted to digits absent from Continuity Top-5; no duplicate overlap between component slots.","Discovery and validation used to select k; holdout not tuned.","Sample targets reused in prior R4 diagnostics; therefore this is exploratory, not independent confirmation.","Strict prior-only walk-forward; metric Top-5 coverage is descriptive, not calibrated probability.","V4 untouched."]};
const dir=resolve("reports/r4-selective-complement");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(out,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";const md=["# R4 Selective Unique Complement Experiment","", "Targets "+targets.length+"; history "+draws.length+"; SHA-256 "+sha,"Target range #"+targets[0].drawId+"–#"+targets.at(-1)!.drawId,"","Complementary candidates are forced to be unique relative to Continuity Top-5; test k=1..4 slots.",""];
for(const p of phaseReports){md.push("## "+p.phase+" (#"+p.from+"–#"+p.to+", n="+p.n+")","","| Method | Hit | Coverage | Δ vs V4 |","|---|---:|---:|---:|");for(const m of p.methods)md.push("| "+m.id+" | "+m.hits+"/"+m.n+" | "+pct(m.rate)+" | "+m.deltaVsV4PP.toFixed(2)+" pp |");md.push("");}
md.push("## Frozen decision","Validation selected: "+chosen.id,"Holdout result: "+frozen.hits+"/"+frozen.n+" ("+pct(frozen.rate)+"), delta vs V4 "+frozen.deltaVsV4PP.toFixed(2)+" pp.","","## Caveats","Exploratory only: target sample overlaps prior R4 diagnostics. Holdout is not pristine. V4 remains unchanged.","");
await writeFile(resolve(dir,"latest.md"),md.join("\n"));console.log(md.join("\n"));
