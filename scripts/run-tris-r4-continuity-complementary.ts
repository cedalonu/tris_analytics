#!/usr/bin/env tsx
/** R4 Continuity + Complementary ranking aggregation experiment. */
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import type {Digit} from "../src/research-core";
type Draw={drawId:number;digits:Digit[]};type Phase="discovery"|"validation"|"holdout";
const csv=await readFile(resolve(process.argv[2]??"data/canonical/Tris.csv"),"utf8");
const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=lines.shift()!.split(",").map(x=>x.trim().toUpperCase());
const col=(n:string)=>header.indexOf(n);
if(col("CONCURSO")<0||[1,2,3,4,5].some(n=>col("R"+n)<0))throw Error("CSV requires CONCURSO and R1-R5.");
const draws:Draw[]=lines.map((line,i)=>{const c=line.split(","),id=Number(c[col("CONCURSO")]),digits=[1,2,3,4,5].map(n=>Number(c[col("R"+n)])) as Digit[];if(!Number.isInteger(id)||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error("Invalid row "+(i+2));return{drawId:id,digits};}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<draws.length;i++){if(draws[i].drawId===draws[i-1].drawId)throw Error("Duplicate draw ID");if(draws[i].drawId!==draws[i-1].drawId+1)throw Error("Chronological gap at "+draws[i].drawId);}
const minTrain=150;if(draws.length-minTrain<80)throw Error("Insufficient history.");
const eligible=draws.slice(minTrain),sampleLimit=500;
const indices=eligible.length<=sampleLimit?eligible.map((_,i)=>minTrain+i):Array.from({length:sampleLimit},(_,i)=>minTrain+Math.floor(i*(eligible.length-1)/(sampleLimit-1)));
const targets=indices.map(index=>draws[index]),dEnd=Math.floor(targets.length*.6),vEnd=Math.floor(targets.length*.8);
const phases:{phase:Phase;start:number;end:number}[]=[{phase:"discovery",start:0,end:dEnd},{phase:"validation",start:dEnd,end:vEnd},{phase:"holdout",start:vEnd,end:targets.length}];
const ds=Array.from({length:10},(_,i)=>i as Digit),rank=(s:number[])=>ds.map(d=>({d,s:s[d]})).sort((a,b)=>b.s-a.s||a.d-b.d).map(x=>x.d);
const borda=(c:Digit[],x:Digit[],cw:number)=>rank(ds.map(d=>cw*(10-c.indexOf(d))+(1-cw)*(10-x.indexOf(d))));
function complementary(pools:Record<string,Digit[]>,cons:Digit[],vw:number){
 const ids=Object.keys(pools).sort(),top=cons.slice(0,3),votes=ds.map(d=>ids.filter(id=>pools[id].includes(d)).length);
 const div=ds.map(d=>{const a=new Set(ids.filter(id=>pools[id].includes(d)));const sims=top.filter(o=>o!==d).map(o=>{const b=new Set(ids.filter(id=>pools[id].includes(o)));let n=0;a.forEach(k=>{if(b.has(k))n++;});const u=new Set([...a,...b]);return u.size?n/u.size:0;});return sims.length?1-sims.reduce((s,v)=>s+v,0)/sims.length:1;});
 const vr=rank(votes),dr=rank(div),v=Array(10).fill(0),q=Array(10).fill(0);vr.forEach((d,i)=>v[d]=10-i);dr.forEach((d,i)=>q[d]=10-i);
 return rank(ds.map(d=>vw*v[d]+(1-vw)*q[d]));
}
type Config={continuityWeight:number;voteWeight:number};
const configs:Config[]=[];for(const cw of [.3,.4,.5,.6,.7,.8])for(const vw of [.5,.6,.7,.8])configs.push({continuityWeight:cw,voteWeight:vw});
const key=(c:Config)=> "C"+c.continuityWeight.toFixed(1)+"-V"+c.voteWeight.toFixed(1);
const predictions:{target:number;actual:Digit;base:Digit[];pools:Record<string,Digit[]>}[]=[];
for(let t=0;t<targets.length;t++){
 const target=targets[t],history=draws.slice(0,indices[t]),h=history.map(x=>x.digits[3]),s=buildAdaptiveSelection(h,3,3,[5]);
 const continuity=s.proposals.find(p=>p.kind==="continuity")!.ranking.map(x=>x.digit),cons=s.proposals.find(p=>p.kind==="pool-consensus")!.ranking.map(x=>x.digit);
 const actual=target.digits[3],base=borda(continuity,complementary(s.base.pools,cons,.7),.5).slice(0,5),pools:Record<string,Digit[]>={};
 for(const c of configs){const comp=complementary(s.base.pools,cons,c.voteWeight);pools[key(c)]=borda(continuity,comp,c.continuityWeight).slice(0,5);}
 predictions.push({target:target.drawId,actual,base,pools});
}
const phasePred=(phase:Phase)=>{const p=phases.find(x=>x.phase===phase)!;return predictions.slice(p.start,p.end);};
const metric=(c:Config,phase:Phase)=>{const rows=phasePred(phase);let hit=0,bhit=0,w=0,l=0,t=0;for(const r of rows){const a=r.pools[key(c)].includes(r.actual),b=r.base.includes(r.actual);if(a)hit++;if(b)bhit++;if(a&&!b)w++;else if(!a&&b)l++;else t++;}return{configId:key(c),config:c,hits:hit,tested:rows.length,rate:hit/rows.length,baselineHits:bhit,baselineRate:bhit/rows.length,pairedWins:w,pairedLosses:l,pairedTies:t,deltaPP:100*(hit-bhit)/rows.length};};
const discovery=configs.map(c=>metric(c,"discovery")).sort((a,b)=>b.rate-a.rate||b.deltaPP-a.deltaPP||a.config.continuityWeight-b.config.continuityWeight||b.config.voteWeight-a.config.voteWeight);
const shortlist=discovery.slice(0,5).map(x=>x.config),validation=shortlist.map(c=>metric(c,"validation")).sort((a,b)=>b.rate-a.rate||b.deltaPP-a.deltaPP||a.config.continuityWeight-b.config.continuityWeight||b.config.voteWeight-a.config.voteWeight),selected=validation[0].config,holdout=metric(selected,"holdout");
const sha=createHash("sha256").update(csv).digest("hex"),holdRows=phasePred("holdout"),baseHold=holdRows.filter(r=>r.base.includes(r.actual)).length;
const output={experiment:"R4-continuity-complementary-aggregation-v1",datasetSha256:sha,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],targetCount:targets.length,sampleLimit,selectedTargetRange:[targets[0].drawId,targets.at(-1)!.drawId],minTrainingDraws:minTrain,phases:phases.map(p=>({phase:p.phase,from:targets[p.start].drawId,to:targets[p.end-1].drawId,count:p.end-p.start})),grid:{continuityWeights:[.3,.4,.5,.6,.7,.8],complementaryVoteWeights:[.5,.6,.7,.8],count:configs.length},baseline:"Actual current V4 R4 reconstructed: 50/50 Borda Continuity/Complementary, Complementary uses 70% pool votes and 30% Jaccard diversity",discoveryTop5:discovery.slice(0,5),validationShortlist:validation,selectedByValidation:selected,holdout:{...holdout,baselineHits:baseHold,baselineRate:baseHold/holdRows.length},notes:["Strict chronological predictions use prior draws only.","Discovery ranks 24 settings; shortlist top five. Validation chooses one frozen setting; holdout reports only that setting.","Selection is exploratory; no holdout tuning.","Metric is winning-digit inclusion in Top-5, not calibrated probability or prize odds.","No production V1-V4 algorithm is modified."]};
const dir=resolve("reports/r4-continuity-complementary");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const md=["# R4 · Continuidad + Complementaria optimization","", "- Valid draws: "+draws.length+" (#"+draws[0].drawId+"–#"+draws.at(-1)!.drawId+")","- SHA-256: "+sha,"- Targets sampled: "+targets.length+" (max "+sampleLimit+", spread evenly across chronology); initial training: "+minTrain,"- Grid: "+configs.length+" variants (Continuity aggregation × Complementary vote/diversity ratio)","- Phases: "+phases.map(p=>p.phase+" #"+targets[p.start].drawId+"–#"+targets[p.end-1].drawId+" ("+(p.end-p.start)+")").join("; "),"","## Discovery top 5","| Config | Continuity wt | Complementary vote wt | Hit | V4 base | Δpp | W/L/T |","|---|---:|---:|---:|---:|---:|---:|",...discovery.slice(0,5).map(x=>"| "+x.configId+" | "+x.config.continuityWeight+" | "+x.config.voteWeight+" | "+pct(x.rate)+" | "+pct(x.baselineRate)+" | "+x.deltaPP.toFixed(2)+" | "+x.pairedWins+"/"+x.pairedLosses+"/"+x.pairedTies+" |"),"","## Validation shortlist","| Config | Hit | Base | Δpp | W/L/T |","|---|---:|---:|---:|---:|",...validation.map(x=>"| "+x.configId+" | "+pct(x.rate)+" | "+pct(x.baselineRate)+" | "+x.deltaPP.toFixed(2)+" | "+x.pairedWins+"/"+x.pairedLosses+"/"+x.pairedTies+" |"),"","Selected and frozen after validation: "+key(selected)+"; Continuity "+(selected.continuityWeight*100)+"%; Complementary vote "+(selected.voteWeight*100)+"%, diversity "+((1-selected.voteWeight)*100)+"%.","","## Holdout (one frozen configuration)","| Selected | Hits | Current V4 | Δpp | W/L/T |","|---|---:|---:|---:|---:|","| "+holdout.configId+" | "+pct(holdout.rate)+" ("+holdout.hits+"/"+holdout.tested+") | "+pct(holdout.baselineRate)+" ("+holdout.baselineHits+"/"+holdout.tested+") | "+holdout.deltaPP.toFixed(2)+" | "+holdout.pairedWins+"/"+holdout.pairedLosses+"/"+holdout.pairedTies+" |","","## Notes","- Only aggregation ratios are changed; base strategy rankings remain intact.","- Discovery and validation are exploratory; holdout reports only the single selected config.","- Coverage metric is not a calibrated probability or guarantee.","- V4 remains unchanged until robustness and prospective validation.",""].join("\n");
await writeFile(resolve(dir,"latest.md"),md);console.log(md);
