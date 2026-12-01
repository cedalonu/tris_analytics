import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildR3MotorRankings} from "../src/research/r3-motor-generator";
import {buildAdaptiveSelection} from "../src/research/adaptive-selection-engine";
import type {Digit} from "../src/research-core";

const input=process.argv[2]??"data/canonical/Tris.csv";
const raw=fs.readFileSync(input,"utf8");
const imported=importTrisCsv(raw);
if(imported.validation.errors.length)throw new Error("CSV inválido: "+imported.validation.errors.join("; "));
const all=[...imported.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const DEV_END_DRAW_ID=31825; // first draw in the previously exposed holdout
const draws=all.filter(d=>d.drawId<DEV_END_DRAW_ID);
if(!draws.length||draws.at(-1)!.drawId!==DEV_END_DRAW_ID-1)throw new Error("No se encontró intacto el límite histórico anterior al holdout: 31825.");
if(draws.length<1000)throw new Error("Histórico de desarrollo insuficiente.");
for(let i=1;i<draws.length;i++)if(draws[i].drawId!==draws[i-1].drawId+1)throw new Error("Hueco cronológico en "+draws[i-1].drawId+" → "+draws[i].drawId);
const minTrain=150;
const motors=["M0","M1","M2","M3"] as const;
const windows=[20,50,100,200,500];
type Stat={hits:number;wins:number;losses:number;ties:number;uniqueHits:number;targets:number;blocks:number[];blockTargets:number[]};
const makeStat=():Stat=>({hits:0,wins:0,losses:0,ties:0,uniqueHits:0,targets:0,blocks:[0,0,0,0,0],blockTargets:[0,0,0,0,0]});
const stats=new Map<string,Stat>();
for(const m of motors)for(const w of windows)stats.set(m+"-w"+w,makeStat());
const pairStats=new Map<string,{overlap:number;spearman:number;targets:number}>();
for(const w of windows)for(let i=0;i<motors.length;i++)for(let j=i+1;j<motors.length;j++)pairStats.set(w+":"+motors[i]+":"+motors[j],{overlap:0,spearman:0,targets:0});
const baseline={hits:0,targets:0};
const pearson=(a:number[],b:number[])=>{
 const ma=a.reduce((s,x)=>s+x,0)/a.length,mb=b.reduce((s,x)=>s+x,0)/b.length;
 let num=0,da=0,db=0;
 for(let i=0;i<a.length;i++){const x=a[i]-ma,y=b[i]-mb;num+=x*y;da+=x*x;db+=y*y;}
 return da&&db?num/Math.sqrt(da*db):0;
};
const rows=[];
for(let i=minTrain;i<draws.length;i++){
 const prior=draws.slice(0,i).map(d=>d.digits[2] as Digit);
 const actual=draws[i].digits[2] as Digit;
 const baseSelection=buildAdaptiveSelection(prior,2,3,[5]);
 const consensus=baseSelection.proposals.find(p=>p.kind==="pool-consensus")?.ranking.map(r=>r.digit)??[0,1,2,3,4,5,6,7,8,9];
 const equilibrium=baseSelection.proposals.find(p=>p.kind==="equilibrium")?.ranking.map(r=>r.digit)??[0,1,2,3,4,5,6,7,8,9];
 const baseScores=Array(10).fill(0);
 for(const ranking of [consensus,equilibrium])ranking.forEach((d,index)=>{baseScores[d]+=10-index;});
 const baseDigits=[0,1,2,3,4,5,6,7,8,9].sort((a,b)=>baseScores[b]-baseScores[a]||a-b).slice(0,5);
 const baseHit=baseDigits.includes(actual);
 baseline.targets++;if(baseHit)baseline.hits++;
 const block=Math.min(4,Math.floor((i-minTrain)*5/Math.max(1,draws.length-minTrain)));
 const rankingsByWindow=new Map<number,Record<typeof motors[number],Digit[]>>();
 for(const w of windows)rankingsByWindow.set(w,buildR3MotorRankings(prior,w));
 for(const w of windows){
  const rankings=rankingsByWindow.get(w)!;
  const hitsByMotor=new Map<typeof motors[number],boolean>();
  const rankVectors=new Map<typeof motors[number],number[]>();
  for(const m of motors){
   const ranking=rankings[m],hit=ranking.slice(0,5).includes(actual);
   hitsByMotor.set(m,hit);
   const s=stats.get(m+"-w"+w)!;
   s.targets++;if(hit){s.hits++;s.blocks[block]++;}
   if(hit&&!baseHit)s.wins++;else if(!hit&&baseHit)s.losses++;else s.ties++;
   s.blockTargets[block]++;
   const vector=Array(10).fill(0);ranking.forEach((d,index)=>{vector[d]=index;});
   rankVectors.set(m,vector);
  }
  for(const m of motors)if(hitsByMotor.get(m)&&motors.filter(other=>other!==m).every(other=>!hitsByMotor.get(other)))stats.get(m+"-w"+w)!.uniqueHits++;
  for(let a=0;a<motors.length;a++)for(let b=a+1;b<motors.length;b++){
   const ma=motors[a],mb=motors[b],key=w+":"+ma+":"+mb,p=pairStats.get(key)!;
   p.overlap+=rankings[ma].slice(0,5).filter(d=>rankings[mb].slice(0,5).includes(d)).length;
   p.spearman+=pearson(rankVectors.get(ma)!,rankVectors.get(mb)!);
   p.targets++;
  }
 }
}
const pct=(a:number,b:number)=>b?a/b*100:0;
const motorRows=motors.flatMap(m=>windows.map(w=>{
 const s=stats.get(m+"-w"+w)!;
 return {motor:m,window:w,hits:s.hits,targets:s.targets,cp5:pct(s.hits,s.targets),deltaVsV3:pct(s.hits-baseline.hits,s.targets),wins:s.wins,losses:s.losses,ties:s.ties,uniqueHits:s.uniqueHits,blockCp5:s.blocks.map((x,j)=>pct(x,s.blockTargets[j]))};
})).sort((a,b)=>b.cp5-a.cp5||a.motor.localeCompare(b.motor)||a.window-b.window);
const diversity=[...pairStats].map(([key,p])=>({key,meanTop5Overlap:p.overlap/p.targets,meanSpearman:p.spearman/p.targets,targets:p.targets}));
const output={
 protocol:"R3 motor diagnostics v1 · exploratory development only",
 source:path.resolve(input),sourceSha256:createHash("sha256").update(raw).digest("hex"),
 dataset:{allDraws:all.length,developmentDraws:draws.length,firstDraw:draws[0].drawId,lastDraw:draws.at(-1)!.drawId,excludedDraws:all.length-draws.length,excludedFirstDraw:all.find(d=>d.drawId>=DEV_END_DRAW_ID)?.drawId??null},
 boundary:{firstPreviouslyExposedHoldoutDraw:DEV_END_DRAW_ID,rule:"No target with drawId >= 31825 is evaluated or used in this report."},
 targets:{minTrain,firstTarget:draws[minTrain].drawId,lastTarget:draws.at(-1)!.drawId,n:draws.length-minTrain},
 baseline:{hits:baseline.hits,targets:baseline.targets,cp5:pct(baseline.hits,baseline.targets)},
 motors:motorRows,diversity,
 warnings:[
  "Exploratory motor diagnostics only; this development history was previously used in earlier R3 research.",
  "The previously exposed holdout beginning at draw 31825 is excluded from target evaluation and is not used for selection.",
  "CP@5 is historical coverage, not calibrated probability or a guarantee.",
  "No engine is promoted by this report; results are for redundancy diagnosis and hypothesis generation."
 ]
};
const outDir="reports/r3-motor-diagnostics";fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const md=[
 "# R3 · Diagnóstico individual y redundancia de motores","",
 `CSV SHA-256: ${output.sourceSha256}`,
 `Desarrollo: concursos ${draws[0].drawId}–${draws.at(-1)!.drawId}; objetivos ${output.targets.n}; entrenamiento mínimo ${minTrain}.`,
 `Límite de exclusión: no se evalúa ningún objetivo desde el concurso ${DEV_END_DRAW_ID} (holdout previo ya expuesto).`,"",
 "## Referencia V3","",
 `- V3 CP@5: ${baseline.hits}/${baseline.targets} = ${pct(baseline.hits,baseline.targets).toFixed(2)}%.`,"",
 "## Motores individuales","",
 "| Motor | Ventana | CP@5 | Δ vs V3 | Aciertos | Exclusivos | W/L/T | Bloques CP@5 |",
 "|---|---:|---:|---:|---:|---:|---:|---|",
 ...motorRows.map(r=>`| ${r.motor} | ${r.window} | ${r.cp5.toFixed(2)}% | ${r.deltaVsV3.toFixed(2)} pp | ${r.hits}/${r.targets} | ${r.uniqueHits} | ${r.wins}/${r.losses}/${r.ties} | ${r.blockCp5.map(x=>x.toFixed(1)).join(" / ")} |`),
 "","## Redundancia entre motores (misma ventana)","","La intersección media indica cuántos dígitos comparten los top-5; Spearman compara el orden completo de los diez dígitos.","",
 "| Par | Intersección top-5 media (0–5) | Spearman medio | Objetivos |",
 "|---|---:|---:|---:|",
 ...diversity.map(r=>`| ${r.key} | ${r.meanTop5Overlap.toFixed(3)} | ${r.meanSpearman.toFixed(3)} | ${r.targets} |`),
 "","## Interpretación y límites","",
 ...output.warnings.map(x=>"- "+x)
].join("\n");
fs.writeFileSync(path.join(outDir,"latest.md"),md+"\n");
console.log(JSON.stringify({dataset:output.dataset,targets:output.targets,baseline:output.baseline,topMotors:motorRows.slice(0,10),diversity,report:outDir},null,2));
