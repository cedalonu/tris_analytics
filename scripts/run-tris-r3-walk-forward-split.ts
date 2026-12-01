import fs from "node:fs";
import path from "node:path";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildR3MotorProposal,type R3MotorName} from "../src/research/r3-motor-generator";
import type {Digit} from "../src/research-core";

const input=process.argv[2]??"data/canonical/Tris.csv";
const raw=fs.readFileSync(input,"utf8");
const imported=importTrisCsv(raw);
if(imported.validation.errors.length)throw new Error("CSV inválido: "+imported.validation.errors.join("; "));
const draws=[...imported.validation.valid].sort((a,b)=>a.drawId-b.drawId);
if(draws.length<1000)throw new Error("Se requieren al menos 1000 sorteos válidos para separar particiones.");
for(let i=1;i<draws.length;i++)if(draws[i].drawId!==draws[i-1].drawId+1)throw new Error("Hueco cronológico en "+draws[i-1].drawId+" → "+draws[i].drawId);
const minTrain=150;
const discoveryEnd=Math.floor(draws.length*.6);
const validationEnd=Math.floor(draws.length*.8);
if(discoveryEnd<=minTrain||validationEnd<=discoveryEnd||validationEnd>=draws.length)throw new Error("Particiones insuficientes.");
const motors:R3MotorName[]=["M0","M1","M2","M3"],windows=[20,50,100,200,500,0];
const configs=Array.from({length:15},(_,i)=>i+1).flatMap(mask=>windows.map(window=>({id:motors.filter((_,i)=>mask&(1<<i)).join("+")+"-w"+(window||"full"),motors:motors.filter((_,i)=>mask&(1<<i)),window})));
type Score={hits:number;wins:number;losses:number;ties:number;targets:number;blocks:number[];blockTargets:number[];paired:number[]};
function empty():Score{return {hits:0,wins:0,losses:0,ties:0,targets:0,blocks:[0,0,0,0,0],blockTargets:[0,0,0,0,0],paired:[]};}
function add(s:Score,hit:boolean,base:boolean,block:number){s.targets++;if(hit)s.hits++;if(hit&&!base)s.wins++;else if(!hit&&base)s.losses++;else s.ties++;s.paired.push(Number(hit)-Number(base));s.blockTargets[block]++;if(hit)s.blocks[block]++;}
function binomialTail(k:number,n:number):number{if(k<=0)return 1;let term=Math.pow(.5,n),sum=term;for(let i=1;i<=n;i++){term*=((n-i+1)/i);if(i>=k)sum+=term;}return sum;}
function exactMcNemar(wins:number,losses:number):number{const n=wins+losses;if(!n)return 1;return Math.min(1,2*Math.min(binomialTail(wins,n),binomialTail(losses,n)));}
function bootstrapCI(values:number[],seedText:string,reps=2000):[number,number]{if(!values.length)return [0,0];let seed=0;for(const ch of seedText)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};const samples:number[]=[];for(let r=0;r<reps;r++){let total=0;for(let i=0;i<values.length;i++)total+=values[Math.floor(random()*values.length)];samples.push(total/values.length*100);}samples.sort((a,b)=>a-b);return [samples[Math.floor(.025*reps)],samples[Math.floor(.975*reps)]];}
function pct(n:number,d:number){return d?n/d*100:0;}
function evaluate(start:number,end:number,selected:typeof configs){
 const baseline=empty(),stats=new Map(selected.map(c=>[c.id,empty()]));
 for(let i=start;i<end;i++){
  const prior=draws.slice(0,i).map(d=>d.digits[2] as Digit),actual=draws[i].digits[2] as Digit;
  const baseDigits=buildR3MotorProposal(prior,2,3,{motorWeight:0,strategyWeight:1}).digits,base=baseDigits.includes(actual);
  const block=Math.min(4,Math.floor((i-start)*5/Math.max(1,end-start)));
  add(baseline,base,base,block);
  for(const c of selected){const digits=buildR3MotorProposal(prior,2,3,{motorWeight:1,strategyWeight:0,motors:c.motors,motorWindow:c.window}).digits;add(stats.get(c.id)!,digits.includes(actual),base,block);}
 }
 return {baseline,stats:Object.fromEntries([...stats].map(([id,s])=>[id,{...s,cp5:pct(s.hits,s.targets),deltaVsV3:pct(s.hits-baseline.hits,s.targets),blockCp5:s.blocks.map((x,i)=>pct(x,s.blockTargets[i])),pairedP:exactMcNemar(s.wins,s.losses),pairedCi95:bootstrapCI(s.paired,c.id+":"+start+":"+end)}]))};
}
const discovery=evaluate(minTrain,discoveryEnd,configs);
const discoveryRows=configs.map(c=>({ ...c,...discovery.stats[c.id]})).sort((a,b)=>b.cp5-a.cp5||a.id.localeCompare(b.id));
const shortlist=discoveryRows.slice(0,5);
const validationConfigs=shortlist.map(({id,motors,window})=>({id,motors,window}));
const validation=evaluate(discoveryEnd,validationEnd,validationConfigs);
const validationRows=validationConfigs.map(c=>({...c,...validation.stats[c.id]})).sort((a,b)=>b.cp5-a.cp5||a.id.localeCompare(b.id));
const selected=validationRows[0];
const holdoutConfig=[{id:selected.id,motors:selected.motors,window:selected.window}];
const holdout=evaluate(validationEnd,draws.length,holdoutConfig);
const holdoutRow={...selected,...holdout.stats[selected.id]};
const output={
 protocol:"R3 chronological nested walk-forward split v1",source:path.resolve(input),
 sourceSha256:(await import("node:crypto")).createHash("sha256").update(raw).digest("hex"),
 dataset:{draws:draws.length,firstDraw:draws[0].drawId,lastDraw:draws.at(-1)!.drawId},
 partitions:{discovery:{startIndex:minTrain,endIndexExclusive:discoveryEnd,firstTarget:draws[minTrain].drawId,lastTarget:draws[discoveryEnd-1].drawId,n:discoveryEnd-minTrain},validation:{startIndex:discoveryEnd,endIndexExclusive:validationEnd,firstTarget:draws[discoveryEnd].drawId,lastTarget:draws[validationEnd-1].drawId,n:validationEnd-discoveryEnd},holdout:{startIndex:validationEnd,endIndexExclusive:draws.length,firstTarget:draws[validationEnd].drawId,lastTarget:draws.at(-1)!.drawId,n:draws.length-validationEnd}},
 baseline:{discovery:{hits:discovery.baseline.hits,n:discovery.baseline.targets,cp5:pct(discovery.baseline.hits,discovery.baseline.targets)},validation:{hits:validation.baseline.hits,n:validation.baseline.targets,cp5:pct(validation.baseline.hits,validation.baseline.targets)},holdout:{hits:holdout.baseline.hits,n:holdout.baseline.targets,cp5:pct(holdout.baseline.hits,holdout.baseline.targets)}},
 discoveryTop:discoveryRows.slice(0,20),validation:validationRows,selectedConfig:selected.id,holdout:holdoutRow,
 warnings:["Particiones cronológicas disjuntas: 60% discovery, 20% validation, 20% holdout; el entrenamiento walk-forward usa solo el prefijo anterior a cada objetivo.","Discovery explora 90 subconjuntos/ventanas; shortlist de cinco pasa a validation; solo el ganador de validation se evalúa en holdout.","El holdout se consulta una sola vez y no se utiliza para ajustar ni seleccionar.","Walk-forward histórico retrospectivo; CP@5 no es probabilidad calibrada ni garantía."]
};
const outDir="reports/r3-walk-forward-split";fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,"latest.json"),JSON.stringify(output,null,2)+"\n");
const md=["# R3 · Walk-forward cronológico con holdout separado","",`CSV SHA-256: ${output.sourceSha256}`,`Concursos: ${draws[0].drawId}–${draws.at(-1)!.drawId} (n=${draws.length})`,"", "## Particiones", "| Partición | Objetivos | Concursos |","|---|---:|---|",...Object.entries(output.partitions).map(([k,v])=>`| ${k} | ${v.n} | ${v.firstTarget}–${v.lastTarget} |`),"","## Discovery · top 20","| Configuración | CP@5 | Aciertos | Δ vs V3 | W/L/T | p McNemar | IC bootstrap 95% |","|---|---:|---:|---:|---:|---:|---|",...discoveryRows.slice(0,20).map(r=>`| ${r.id} | ${r.cp5.toFixed(2)}% | ${r.hits}/${r.targets} | ${r.deltaVsV3.toFixed(2)} pp | ${r.wins}/${r.losses}/${r.ties} | ${r.pairedP.toFixed(4)} | [${r.pairedCi95[0].toFixed(2)}, ${r.pairedCi95[1].toFixed(2)}] pp |`),"","## Validation · shortlist","| Configuración | CP@5 | Aciertos | Δ vs V3 |","|---|---:|---:|---:|",...validationRows.map(r=>`| ${r.id} | ${r.cp5.toFixed(2)}% | ${r.hits}/${r.targets} | ${r.deltaVsV3.toFixed(2)} pp |`),"","## Holdout bloqueado","",`- Configuración seleccionada antes de abrir holdout: **${selected.id}**`,`- Resultado holdout: ${holdoutRow.hits}/${holdoutRow.targets} = ${holdoutRow.cp5.toFixed(2)}% CP@5`,`- V3: ${holdout.baseline.hits}/${holdout.baseline.targets} = ${pct(holdout.baseline.hits,holdout.baseline.targets).toFixed(2)}% CP@5`,`- Diferencia absoluta: ${holdoutRow.deltaVsV3.toFixed(2)} pp`,`- W/L/T: ${holdoutRow.wins}/${holdoutRow.losses}/${holdoutRow.ties}; p exacto McNemar = ${holdoutRow.pairedP.toFixed(4)}`,`- IC bootstrap pareado 95%: [${holdoutRow.pairedCi95[0].toFixed(2)}, ${holdoutRow.pairedCi95[1].toFixed(2)}] pp`,"","## Advertencias",...output.warnings.map(x=>"- "+x)].join("\n");
fs.writeFileSync(path.join(outDir,"latest.md"),md+"\n");
console.log(JSON.stringify({partitions:output.partitions,baseline:output.baseline,discoveryTop:discoveryRows.slice(0,5),validation:validationRows,selectedConfig:selected.id,holdout:holdoutRow,report:outDir},null,2));
