import fs from "node:fs";
import path from "node:path";
import {buildR3MotorProposal} from "../src/research/r3-motor-generator";
import type {Digit} from "../src/research-core";

type Draw={drawId:number;digit:Digit};
type Candidate={label:string;motorWeight:number;strategyWeight:number;hits:number;tested:number;winsVsV3:number;lossesVsV3:number;tiesVsV3:number;rate:number;liftVsV3:number|null};
const input=process.argv[2]??"data/canonical/Tris.csv";
const minTrain=Number(process.env.TRIS_R3_MIN_TRAIN??150);
const sampleLimit=Number(process.env.TRIS_R3_SAMPLE_LIMIT??250);
const seed=Number(process.env.TRIS_R3_BOOTSTRAP_SEED??20261201);
const reps=Number(process.env.TRIS_R3_BOOTSTRAP_REPS??2000);
const weights=[0,0.25,0.5,0.7,0.85,1];
function parseCsv(text:string):Draw[]{
 const lines=text.trim().split(/\r?\n/);
 const headers=lines[0].split(",").map(v=>v.trim().replace(/^"|"$/g,""));
 const idIndex=headers.indexOf("CONCURSO"),digitIndex=headers.indexOf("R3");
 if(idIndex<0||digitIndex<0)throw new Error("CSV debe contener CONCURSO y R3.");
 const rows:Draw[]=[];
 for(const line of lines.slice(1)){
  if(!line.trim())continue;
  const cols=line.split(",").map(v=>v.trim().replace(/^"|"$/g,""));
  const drawId=Number(cols[idIndex]),digit=Number(cols[digitIndex]);
  if(Number.isInteger(drawId)&&Number.isInteger(digit)&&digit>=0&&digit<=9)rows.push({drawId,digit:digit as Digit});
 }
 return rows.sort((a,b)=>a.drawId-b.drawId);
}
function sampleIndices(start:number,end:number,count:number):number[]{
 const available=end-start+1;
 if(available<=0)return [];
 if(available<=count)return Array.from({length:available},(_,i)=>start+i);
 if(count<=1)return [end];
 return Array.from({length:count},(_,i)=>Math.round(start+i*(available-1)/(count-1)));
}
function rngFactory(initial:number){let state=initial>>>0;return()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function quantile(values:number[],p:number){const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.max(0,Math.floor(p*(sorted.length-1))))]??0;}
function bootstrapCI(differences:number[]){
 if(!differences.length)return {lower:0,upper:0};
 const random=rngFactory(seed),means:number[]=[];
 for(let r=0;r<reps;r++){let sum=0;for(let i=0;i<differences.length;i++)sum+=differences[Math.floor(random()*differences.length)];means.push(sum/differences.length);}
 return {lower:quantile(means,0.025),upper:quantile(means,0.975)};
}
function main(){
 const draws=parseCsv(fs.readFileSync(input,"utf8"));
 const indices=sampleIndices(minTrain,draws.length-1,sampleLimit);
 if(indices.length<20)throw new Error("Muestra insuficiente: se requieren al menos 20 objetivos posteriores al mínimo de entrenamiento.");
 const candidates:Candidate[]=weights.map(motorWeight=>({label:`${Math.round(motorWeight*100)}/${Math.round((1-motorWeight)*100)}`,motorWeight,strategyWeight:1-motorWeight,hits:0,tested:0,winsVsV3:0,lossesVsV3:0,tiesVsV3:0,rate:0,liftVsV3:null}));
 const paired:Record<string,number[]>={};
 for(const candidate of candidates)paired[candidate.label]=[];
 const rows:{drawId:number;actual:Digit;proposals:Record<string,Digit[]>;hits:Record<string,boolean>}[]=[];
 for(const index of indices){
  const prior=draws.slice(0,index).map(d=>d.digit),actual=draws[index].digit;
  const proposalByWeight=new Map<number,Digit[]>();
  for(const candidate of candidates){
   const proposal=buildR3MotorProposal(prior,2,3,{motorWeight:candidate.motorWeight,strategyWeight:candidate.strategyWeight});
   proposalByWeight.set(candidate.motorWeight,proposal.digits);
   const hit=proposal.digits.includes(actual)?1:0;
   candidate.hits+=hit;candidate.tested++;
  }
  const v3Hit=proposalByWeight.get(0)!.includes(actual);
  const proposals:Record<string,Digit[]>={},hits:Record<string,boolean>={};
  for(const candidate of candidates){
   const digits=proposalByWeight.get(candidate.motorWeight)!;
   const hit=digits.includes(actual);
   proposals[candidate.label]=digits;hits[candidate.label]=hit;
   const diff=(hit?1:0)-(v3Hit?1:0);
   paired[candidate.label].push(diff);
   if(candidate.motorWeight!==0){
    if(diff>0)candidate.winsVsV3++;
    else if(diff<0)candidate.lossesVsV3++;
    else candidate.tiesVsV3++;
   }
  }
  rows.push({drawId:draws[index].drawId,actual,proposals,hits});
 }
 for(const candidate of candidates){
  candidate.rate=candidate.tested?candidate.hits/candidate.tested:0;
  candidate.liftVsV3=candidate.motorWeight===0?0:candidate.rate-candidates[0].rate;
 }
 const results=candidates.map(candidate=>{
  const differences=paired[candidate.label];
  const ci=bootstrapCI(differences);
  return {...candidate,pairedDifference:differences.reduce((a,b)=>a+b,0)/differences.length,pairedBootstrap95:ci};
 });
 const output={experiment:"R3 motor generator blend sensitivity V1",createdAt:new Date().toISOString(),source:path.resolve(input),drawCount:draws.length,firstDraw:draws[0]?.drawId,lastDraw:draws.at(-1)?.drawId,minTrain,sampleCount:indices.length,poolSize:3,budget:5,seed,reps,results,rows,warnings:["Muestra histórica cronológica equiespaciada; no es evidencia prospectiva congelada.","Los pesos se comparan como sensibilidad exploratoria; no seleccionar el máximo de esta misma muestra como estimación no sesgada.","V3 de referencia equivale a 0% motores / 100% Consenso+Equilibrio.","Todos los candidatos se evalúan en los mismos concursos objetivo y con el mismo historial previo."]};
 const dir="reports/r3-motor-generator";fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(pathJoin(dir,"latest.json"),JSON.stringify(output,null,2)+"\n");
 const md=["# R3 motor generator · walk-forward sensitivity","",`- Concursos fuente: ${draws.length} (${draws[0]?.drawId}–${draws.at(-1)?.drawId})`,`- Objetivos: ${indices.length}; mínimo de entrenamiento: ${minTrain}`,"- Pool interno: 3 · presupuesto: 5","", "| Motores / estrategias | Aciertos | CP@5 | Gana vs V3 | Pierde vs V3 | Empata | Diferencia pareada | IC bootstrap 95% |","|---:|---:|---:|---:|---:|---:|---:|---:|",...results.map(r=>`| ${r.label} | ${r.hits}/${r.tested} | ${(r.rate*100).toFixed(2)}% | ${r.winsVsV3} | ${r.lossesVsV3} | ${r.tiesVsV3} | ${(r.pairedDifference*100).toFixed(2)} pp | [${(r.pairedBootstrap95.lower*100).toFixed(2)}, ${(r.pairedBootstrap95.upper*100).toFixed(2)}] pp |`),"", "## Advertencias","",...output.warnings.map(w=>"- "+w),"","## Detalle por concurso","", "| Concurso | R3 real | V3 0/100 | 25/75 | 50/50 | 70/30 | 85/15 | Motor 100/0 |","|---:|---:|---|---|---|---|---|---|",...rows.map(r=>`| ${r.drawId} | ${r.actual} | ${r.proposals["0/100"].join(" ")} ${r.hits["0/100"]?"✓":"×"} | ${r.proposals["25/75"].join(" ")} ${r.hits["25/75"]?"✓":"×"} | ${r.proposals["50/50"].join(" ")} ${r.hits["50/50"]?"✓":"×"} | ${r.proposals["70/30"].join(" ")} ${r.hits["70/30"]?"✓":"×"} | ${r.proposals["85/15"].join(" ")} ${r.hits["85/15"]?"✓":"×"} | ${r.proposals["100/0"].join(" ")} ${r.hits["100/0"]?"✓":"×"} |`)].join("\n");
 fs.writeFileSync(pathJoin(dir,"latest.md"),md+"\n");
 console.log(JSON.stringify({drawCount:draws.length,sampleCount:indices.length,results:results.map(r=>({blend:r.label,hits:r.hits,tested:r.tested,rate:r.rate,pairedDifference:r.pairedDifference,ci:r.pairedBootstrap95,wins:r.winsVsV3,losses:r.lossesVsV3,ties:r.tiesVsV3})),report:dir},null,2));
}
function pathJoin(...parts:string[]){return path.join(...parts);}
main();
