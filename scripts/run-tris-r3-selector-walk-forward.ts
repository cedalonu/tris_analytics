// CI trigger: ensure selector walk-forward is executed on the research branch.
import fs from "node:fs";
import path from "path";
import {createHash} from "crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildR3MotorRankings} from "../src/research/r3-motor-generator";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import {selectR3MotorByRecentPerformance, type R3MotorObservation} from "../src/research/r3-motor-selector";
import type {Digit} from "../src/research-core";
const input=process.argv[2]??"data/canonical/Tris.csv", raw=fs.readFileSync(input,"utf8"), imported=importTrisCsv(raw);
if(imported.validation.errors.length)throw new Error("CSV invalid: "+imported.validation.errors.join("; "));
const draws=[...imported.validation.valid].sort((a,b)=>a.drawId-b.drawId), boundary=31825, dev=draws.filter(d=>d.drawId<boundary);
if(dev.at(-1)?.drawId!==boundary-1)throw new Error("Holdout boundary not preserved.");
for(let i=1;i<dev.length;i++)if(dev[i].drawId!==dev[i-1].drawId+1)throw new Error("Chronological gap");
const minTrain=150, windows=[20,50,100,200,500] as const, motors=["M0","M1","M2","M3"] as const;
const observations:R3MotorObservation[]=[];
const metrics:any=Object.fromEntries(["V3","M0-w20","Adaptive"].map(k=>[k,{hits:0,n:0,blocks:Array(5).fill(0),blockN:Array(5).fill(0)}]));
const paired:any={adaptiveVsV3:{wins:0,losses:0,ties:0},m0VsV3:{wins:0,losses:0,ties:0}}, blocks:any[]=[];
for(let i=minTrain;i<dev.length;i++){
 const history=dev.slice(0,i).map(d=>d.digits[2] as Digit), actual=dev[i].digits[2] as Digit, block=Math.min(4,Math.floor((i-minTrain)*5/Math.max(1,dev.length-minTrain)));
 const v3=buildAdaptiveSelection(history,2,3,[5]), ranks=v3.proposals.filter(p=>["pool-consensus","equilibrium"].includes(p.kind)).map(p=>p.ranking.map(x=>x.digit));
 const scores=Array(10).fill(0);ranks.forEach(r=>r.forEach((d,j)=>scores[d]+=10-j));
 const v3top=[0,1,2,3,4,5,6,7,8,9].sort((a,b)=>scores[b]-scores[a]||a-b).slice(0,5);
 const allRanks=new Map<string,Digit[]>();for(const w of windows){const rs=buildR3MotorRankings(history,w);for(const m of motors)allRanks.set(m+":"+w,rs[m]);}
 const fixed=allRanks.get("M0:20")!.slice(0,5), selector=selectR3MotorByRecentPerformance(observations,{lookback:200,minSamples:50}), adaptive=allRanks.get(selector.motor+":"+selector.window)!.slice(0,5);
 const hits={V3:v3top.includes(actual),"M0-w20":fixed.includes(actual),Adaptive:adaptive.includes(actual)};
 for(const key of Object.keys(hits)){const m=metrics[key];m.n++;m.blockN[block]++;if(hits[key]){m.hits++;m.blocks[block]++;}}
 for(const [key,a,b] of [["adaptiveVsV3",hits.Adaptive,hits.V3],["m0VsV3",hits["M0-w20"],hits.V3]] as const){const p=paired[key];if(a&&!b)p.wins++;else if(!a&&b)p.losses++;else p.ties++;}
 for(const motor of motors)for(const window of windows)observations.push({drawId:dev[i].drawId,motor,window,hit:allRanks.get(motor+":"+window)!.slice(0,5).includes(actual)});
 blocks.push({drawId:dev[i].drawId,block,selected:selector.motor+"-w"+selector.window,selectorSamples:selector.samples,selectorHitRate:selector.hitRate,hits});
}
const pct=(h:number,n:number)=>n?h/n*100:0;
const report:any={protocol:"R3 selector walk-forward v1 (exploratory; no old holdout reuse)",sourceSha256:createHash("sha256").update(raw).digest("hex"),dataset:{all:draws.length,development:dev.length,first:dev[0].drawId,last:dev.at(-1)!.drawId,excludedStart:boundary},targets:{n:blocks.length,first:dev[minTrain].drawId,last:dev.at(-1)!.drawId,minTraining:minTrain},metrics:Object.fromEntries(Object.entries(metrics).map(([k,m]:any)=>[k,{hits:m.hits,n:m.n,cp5:pct(m.hits,m.n),blocks:m.blocks.map((h:number,j:number)=>pct(h,m.blockN[j]))}])),paired,selectionFrequency:Object.fromEntries([...new Set(blocks.map(b=>b.selected))].map(k=>[k,blocks.filter(b=>b.selected===k).length])),warnings:["Exploratory only: development data previously used in research.","Previously exposed holdout 31825+ excluded.","Selector uses prior completed-target motor observations only."]};
const out="reports/r3-selector-walk-forward";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"latest.json"),JSON.stringify(report,null,2)+"\n");
const lines=["# R3 selector walk-forward v1","", "CSV SHA-256: "+report.sourceSha256,"Targets "+report.targets.n+"; draws "+report.targets.first+"–"+report.targets.last+"; min training "+minTrain,"Excluded holdout boundary: "+boundary,"","| Method | Hits | CP@5 | Blocks CP@5 |","|---|---:|---:|---|"];
for(const [k,m] of Object.entries(report.metrics) as any)lines.push("| "+k+" | "+m.hits+"/"+m.n+" | "+m.cp5.toFixed(2)+"% | "+m.blocks.map((x:number)=>x.toFixed(1)).join(" / ")+" |");
lines.push("","## Paired comparison","Adaptive vs V3 W/L/T: "+paired.adaptiveVsV3.wins+"/"+paired.adaptiveVsV3.losses+"/"+paired.adaptiveVsV3.ties,"M0/20 vs V3 W/L/T: "+paired.m0VsV3.wins+"/"+paired.m0VsV3.losses+"/"+paired.m0VsV3.ties,"","## Selector frequency");
for(const [k,v] of Object.entries(report.selectionFrequency))lines.push("- "+k+": "+v+" targets");
lines.push("","## Limitations",...report.warnings.map((x:string)=>"- "+x));
fs.writeFileSync(path.join(out,"latest.md"),lines.join("\n")+"\n");console.log(JSON.stringify(report,null,2));
