#!/usr/bin/env tsx
/** Past-only set stability audit of P2/P3 candidate pools across windows. */
import {readFile,mkdir,writeFile} from "node:fs/promises";import {createHash} from "node:crypto";import {resolve,basename} from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";import {buildResearchPools,type Digit,type ResearchPoolMethod} from "../src/research-core";
import {summarizeSetStability} from "../src/research/window-set-stability-audit";
const file=process.argv[2];if(!file){console.error("Usage: npm run research:window-set-stability -- CSV");process.exit(2);}
const csv=await readFile(resolve(file),"utf8"),imp=importTrisCsv(csv),draws=imp.validation.valid;
if(imp.validation.errors.length||imp.validation.warnings.some(w=>w.startsWith("draw gap ")))throw new Error("invalid canonical history");
const minTrain=1000,remain=draws.length-minTrain,discoveryEnd=minTrain+Math.floor(remain*.6),validationEnd=minTrain+Math.floor(remain*.8);
const phases=[{phase:"discovery",start:minTrain,end:discoveryEnd},{phase:"validation",start:discoveryEnd,end:validationEnd},{phase:"holdout",start:validationEnd,end:draws.length}];
const windows=[50,100,200],budgets=[3,5,7],methods:ResearchPoolMethod[]=["long-absence","short-absence"],rows:any[]=[];
for(let position=0;position<5;position++){
 const digits=draws.map(d=>d.digits[position]);
 for(const phase of phases)for(const method of methods)for(const budget of budgets){
  let hitsByWindow=Object.fromEntries(windows.map(w=>[w,0])),meanJaccard=0,meanOverlap=0,exactRate=0;
  for(let i=phase.start;i<phase.end;i++){
   const sets:Digit[][]=[];
   for(const w of windows){const history=digits.slice(Math.max(0,i-2*w),i),rankings=buildResearchPools(history,methods,10,w),set=rankings[method]!.slice(0,budget);sets.push(set);if(set.includes(digits[i]))hitsByWindow[w]++;}
   const st=summarizeSetStability(sets);meanJaccard+=st.meanJaccard;meanOverlap+=st.meanOverlap;if(st.exactMatchRate===1)exactRate++;
  }
  const n=phase.end-phase.start;
  rows.push({position,phase:phase.phase,method,budget,meanDrawJaccard:meanJaccard/n,meanDrawOverlap:meanOverlap/n,exactAcrossWindows:exactRate/n,
   hitRates:Object.fromEntries(windows.map(w=>[w,hitsByWindow[w]/n])),tested:n});
 }
}
const sha=createHash("sha256").update(csv).digest("hex"),out={method:"tris-single-method-window-set-stability-v1",generatedAt:new Date().toISOString(),inputFile:basename(file),sha256:sha,validDraws:draws.length,drawRange:[draws[0].drawId,draws.at(-1)!.drawId],phases:phases.map(p=>({phase:p.phase,startDrawId:draws[p.start].drawId,endDrawId:draws[p.end-1].drawId,testedDraws:p.end-p.start})),methods,windows,budgets,rows,limitations:["All pools and target outcomes are computed using past draws only.","Window-level candidate overlap is descriptive; candidate sets are not independent.","Discovery is exploratory; validation and holdout are chronological and no formula is changed.","Digit inclusion is not prize probability, EV, or evidence of future advantage."]};
const dir=resolve("reports/window-set-stability");await mkdir(dir,{recursive:true});await writeFile(resolve(dir,"latest.json"),JSON.stringify(out,null,2)+"\n");
const pct=(x:number)=>(100*x).toFixed(2)+"%";\nconst lines=["# TRIS · estabilidad de conjuntos por ventana","","Historical CSV: "+basename(file),"SHA-256: "+sha,"","| Phase | Position | Method | K | Mean overlap | Mean Jaccard | Same-set rate | Hit rates by window (50/100/200) |","|---|---|---|---:|---:|---:|---:|",...rows.map(r=>"| "+r.phase+" | R"+(r.position+1)+" | "+r.method+" | "+r.budget+" | "+r.meanDrawOverlap.toFixed(3)+" | "+r.meanDrawJaccard.toFixed(3)+" | "+pct(r.exactAcrossWindows)+" | "+windows.map(w=>pct(r.hitRates[w])).join(" / ")+" |"),"","## Limitations",...out.limitations.map(x=>"- "+x)].join("\n");
await writeFile(resolve(dir,"latest.md"),lines);console.log(lines);
