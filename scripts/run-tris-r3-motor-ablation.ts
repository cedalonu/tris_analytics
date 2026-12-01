import fs from "node:fs";
import path from "node:path";
import {buildR3MotorProposal, type R3MotorName} from "../src/research/r3-motor-generator";
import type {Digit} from "../src/research-core";

type Draw={drawId:number;digit:Digit};
type Config={label:string;motors:R3MotorName[];window:number};
const input=process.argv[2]??"data/canonical/Tris.csv";
const minTrain=Number(process.env.TRIS_R3_ABLATION_MIN_TRAIN??150);
const sampleLimit=Number(process.env.TRIS_R3_ABLATION_SAMPLE_LIMIT??250);
const motorNames:R3MotorName[]=["M0","M1","M2","M3"];
const windows=[20,50,100,200,500,0];
function parseCsv(raw:string):Draw[]{
 const lines=raw.trim().split(/\r?\n/),headers=lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,""));
 const ci=headers.indexOf("CONCURSO"),ri=headers.indexOf("R3");
 if(ci<0||ri<0)throw new Error("CSV requiere CONCURSO y R3.");
 return lines.slice(1).filter(Boolean).map(line=>{const x=line.split(",").map(v=>v.trim().replace(/^"|"$/g,""));return {drawId:Number(x[ci]),digit:Number(x[ri]) as Digit};})
 .filter(x=>Number.isInteger(x.drawId)&&Number.isInteger(x.digit)&&x.digit>=0&&x.digit<=9).sort((a,b)=>a.drawId-b.drawId);
}
function indices(start:number,end:number,count:number){const n=end-start+1;if(n<=count)return Array.from({length:Math.max(0,n)},(_,i)=>start+i);return Array.from({length:count},(_,i)=>Math.round(start+i*(n-1)/(count-1)));}
function subsets():R3MotorName[][]{const out:R3MotorName[][]=[];for(let mask=1;mask<16;mask++)out.push(motorNames.filter((_,i)=>(mask&(1<<i))!==0));return out;}
function main(){
 const draws=parseCsv(fs.readFileSync(input,"utf8")),targets=indices(minTrain,draws.length-1,sampleLimit);
 if(targets.length<20)throw new Error("Se requieren al menos 20 concursos objetivo.");
 const configs:Config[]=subsets().flatMap(motors=>windows.map(window=>({motors,window,label=`${motors.join("+")} · ${window||"historia completa"}`})));
 const stats=configs.map(config=>({...config,hits:0,wins:0,losses:0,ties:0,blockHits:[0,0,0,0,0]}));
 let baselineHits=0;
 const detail:Array<{drawId:number;actual:Digit;baseline:Digit[];results:Record<string,{digits:Digit[];hit:boolean}>}>=[];
 for(let t=0;t<targets.length;t++){
  const idx=targets[t],prior=draws.slice(0,idx).map(x=>x.digit),actual=draws[idx].digit;
  const baseline=buildR3MotorProposal(prior,2,3,{motorWeight:0,strategyWeight:1}).digits;
  const baselineHit=baseline.includes(actual);if(baselineHit)baselineHits++;
  const results:Record<string,{digits:Digit[];hit:boolean}>={};
  for(let j=0;j<configs.length;j++){
   const cfg=configs[j],digits=buildR3MotorProposal(prior,2,3,{motorWeight:1,strategyWeight:0,motors:cfg.motors,motorWindow:cfg.window}).digits;
   const hit=digits.includes(actual);if(hit)stats[j].hits++;
   if(hit&&!baselineHit)stats[j].wins++;else if(!hit&&baselineHit)stats[j].losses++;else stats[j].ties++;
   const block=Math.min(4,Math.floor(t*5/targets.length));if(hit)stats[j].blockHits[block]++;
   results[cfg.label]={digits,hit};
  }
  detail.push({drawId:draws[idx].drawId,actual,baseline,results});
 }
 const results=stats.map(s=>({label:s.label,motors:s.motors,window:s.window||"full",hits:s.hits,tested:targets.length,cp5:s.hits/targets.length*100,liftVsV3:(s.hits-baselineHits)/targets.length*100,winsVsV3:s.wins,lossesVsV3:s.losses,tiesVsV3:s.ties,blockCp5:s.blockHits.map(n=>n/Math.ceil(targets.length/5)*100)})).sort((a,b)=>b.cp5-a.cp5||a.label.localeCompare(b.label));
 const output={experiment:"R3 individual motor and subset ablation V1",source:path.resolve(input),drawCount:draws.length,firstDraw:draws[0]?.drawId,lastDraw:draws.at(-1)?.drawId,minTrain,sampleCount:targets.length,poolSize:3,budget:5,baseline:{label:"V3 Consenso + Equilibrio",hits:baselineHits,cp5:baselineHits/targets.length*100},results,detail,warnings:["Walk-forward cronológico: cada propuesta usa solo concursos anteriores al objetivo.","Ventanas 20/50/100/200/500 incrementos; full usa toda la historia disponible.","90 configuraciones comparadas sobre los mismos objetivos; ranking exploratorio sujeto a sesgo de selección múltiple.","No se ajusta ni sustituye V3; CP@5 histórico no garantiza resultados futuros."]};
 const dir="reports/r3-motor-ablation";fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
 const md=["# R3 · Ablación de motores individuales y subconjuntos","",`- Fuente: ${draws.length} concursos (${draws[0]?.drawId}–${draws.at(-1)?.drawId})`,`- Objetivos: ${targets.length} · entrenamiento mínimo: ${minTrain}`,`- V3 referencia: ${baselineHits}/${targets.length} · ${(baselineHits/targets.length*100).toFixed(2)}% CP@5`,"","| Configuración | Aciertos | CP@5 | Diferencia vs V3 | Gana | Pierde | Empata | Bloques 1–5 |","|---|---:|---:|---:|---:|---:|---:|---|",...results.map(r=>`| ${r.label} | ${r.hits}/${r.tested} | ${r.cp5.toFixed(2)}% | ${r.liftVsV3>=0?"+":""}${r.liftVsV3.toFixed(2)} pp | ${r.winsVsV3} | ${r.lossesVsV3} | ${r.tiesVsV3} | ${r.blockCp5.map(x=>x.toFixed(0)+"%").join(" / ")} |`),"","## Advertencias","",...output.warnings.map(x=>"- "+x)].join("\n");
 fs.writeFileSync(path.join(dir,"latest.md"),md+"\n");
 console.log(JSON.stringify({drawCount:draws.length,sampleCount:targets.length,baseline:output.baseline,top:results.slice(0,12),report:dir},null,2));
}
main();
