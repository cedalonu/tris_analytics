import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildV4Report} from "../src/HybridV4Panel";

const file=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(file,"utf8");
const imported=importTrisCsv(raw);
if(imported.validation.errors.length||imported.validation.warnings.some(x=>x.startsWith("draw gap "))) throw new Error("CSV canónico inválido.");
const draws=[...imported.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const v4=buildV4Report(draws as any,3,5,5000) as any;
const rows=v4.backtest as Array<{drawId:number;actual:number[];rankings:number[][]}>;
if(!rows?.length) throw new Error("No se pudo reconstruir V4.");
for(const row of rows) for(let p=0;p<5;p++) if(row.rankings[p]?.length!==10||new Set(row.rankings[p]).size!==10||!row.rankings[p].includes(row.actual[p])) throw new Error("Ranking inválido #"+row.drawId+" R"+(p+1));

const windows=[100,300,500,1000],priors=[5,20,50],blockSize=40,maxWindow=Math.max(...windows);
const starts=Array.from({length:Math.floor((rows.length-maxWindow)/blockSize)},(_,i)=>maxWindow+i*blockSize).filter(s=>s+blockSize<=rows.length);
const dEnd=Math.floor(starts.length*.6),vEnd=Math.floor(starts.length*.8);
const phaseAt=(i:number)=>i<dEnd?"discovery":i<vEnd?"validation":"holdout";
type Outcome={drawId:number;phase:string;baseline:boolean[];corrected:boolean[]};
const outcomes=new Map<string,Outcome[]>();
const metrics=new Map<string,{phase:string;window:number;prior:number;draws:number;pos:number[];integral:number;basePos:number[];baseIntegral:number}>();
const key=(w:number,a:number)=>w+"-"+a;
for(const w of windows)for(const a of priors)for(const phase of ["discovery","validation","holdout"]){
 metrics.set(key(w,a)+"-"+phase,{phase,window:w,prior:a,draws:0,pos:[0,0,0,0,0],integral:0,basePos:[0,0,0,0,0],baseIntegral:0});
 outcomes.set(key(w,a),[]);
}
for(let fi=0;fi<starts.length;fi++){
 const start=starts[fi],phase=phaseAt(fi),test=rows.slice(start,start+blockSize);
 for(const w of windows){
  const train=rows.slice(start-w,start);
  const opp=Array.from({length:5},()=>Array.from({length:10},()=>Array(10).fill(0)));
  const hit=Array.from({length:5},()=>Array.from({length:10},()=>Array(10).fill(0)));
  const base=Array.from({length:5},()=>Array(10).fill(0));
  for(const tr of train)for(let p=0;p<5;p++){
   base[p][tr.actual[p]]++;
   for(let d=0;d<10;d++){const rank=tr.rankings[p].indexOf(d);opp[p][d][rank]++;if(tr.actual[p]===d)hit[p][d][rank]++;}
  }
  for(const prior of priors){
   const m=metrics.get(key(w,prior)+"-"+phase)!;
   const list=outcomes.get(key(w,prior))!;
   for(const row of test){
    const baseline:boolean[]=[],corrected:boolean[]=[];
    for(let p=0;p<5;p++){
     const originalRank=row.rankings[p].indexOf(row.actual[p])+1;
     const scored=row.rankings[p].map((digit,originalIndex)=>({digit,score:(hit[p][digit][originalIndex]+prior*(base[p][digit]/w))/(opp[p][digit][originalIndex]+prior),originalIndex}))
      .sort((a,b)=>b.score-a.score||a.originalIndex-b.originalIndex||a.digit-b.digit);
     baseline.push(originalRank<=5);
     corrected.push(scored.findIndex(x=>x.digit===row.actual[p])<5);
    }
    m.draws++;for(let p=0;p<5;p++){if(baseline[p])m.basePos[p]++;if(corrected[p])m.pos[p]++;}
    if(baseline.every(Boolean))m.baseIntegral++;
    if(corrected.every(Boolean))m.integral++;
    list.push({drawId:row.drawId,phase,baseline,corrected});
   }
  }
 }
}
const configRows=[...metrics.values()];
const selected=Array.from({length:5},(_,p)=>configRows.filter(x=>x.phase==="discovery").sort((a,b)=>b.pos[p]-a.pos[p]||a.window-b.window||a.prior-b.prior)[0]).map((x,p)=>({position:"R"+(p+1),window:x.window,priorStrength:x.prior,discoveryHits:x.pos[p],baselineDiscoveryHits:x.basePos[p]}));
const composite:any={};
for(const phase of ["discovery","validation","holdout"]){
 const ids=new Set(configRows.find(x=>x.phase===phase) ? [...outcomes.values()].flat().filter(x=>x.phase===phase).map(x=>x.drawId):[]);
 const phaseRows=[...ids].sort((a,b)=>a-b);
 const basePos=[0,0,0,0,0],correctedPos=[0,0,0,0,0];let baseIntegral=0,correctedIntegral=0;
 const lookup=selected.map(s=>new Map(outcomes.get(key(s.window,s.priorStrength))!.filter(x=>x.phase===phase).map(x=>[x.drawId,x])));
 for(const id of phaseRows){
  let bAll=true,cAll=true;
  for(let p=0;p<5;p++){
   const o=lookup[p].get(id)!;const b=o.baseline[p],c=o.corrected[p];
   if(b)basePos[p]++;else bAll=false;if(c)correctedPos[p]++;else cAll=false;
  }
  if(bAll)baseIntegral++;if(cAll)correctedIntegral++;
 }
 composite[phase]={draws:phaseRows.length,baselinePositionHits:basePos,correctedPositionHits:correctedPos,deltaPositionHits:correctedPos.reduce((a:number,b:number)=>a+b,0)-basePos.reduce((a:number,b:number)=>a+b,0),baselineIntegralHits:baseIntegral,correctedIntegralHits:correctedIntegral,deltaIntegralHits:correctedIntegral-baseIntegral,positions:selected.map((s,p)=>({position:s.position,window:s.window,priorStrength:s.priorStrength,baselineHits:basePos[p],correctedHits:correctedPos[p],delta:correctedPos[p]-basePos[p]}))};
}
const summarize=(phase:string)=>configRows.filter(x=>x.phase===phase).map(x=>({window:x.window,priorStrength:x.prior,positionDelta:x.pos.map((v,p)=>v-x.basePos[p]),integralDelta:x.integral-x.baseIntegral}));
const sha256=createHash("sha256").update(raw).digest("hex");
const output={experiment:"rank-correction position-specific parameter selection v1",generatedAt:new Date().toISOString(),source:{file,sha256,validDraws:draws.length,backtestDraws:rows.length,firstDraw:rows[0].drawId,lastDraw:rows.at(-1)!.drawId},design:{windows,priorStrengths:priors,blockSize,folds:starts.length,phases:{discovery:dEnd,validation:vEnd-dEnd,holdout:starts.length-vEnd},selection:"For each position independently, choose the window and prior with the most Top-5 hits in discovery only. Freeze these five parameter pairs and evaluate their combined per-draw result in validation and holdout.",noLeakage:"Each test block is corrected using only the immediately preceding W draws; validation and holdout do not participate in parameter selection."},selectedByPosition:selected,composite,configurationDeltas:{discovery:summarize("discovery"),validation:summarize("validation"),holdout:summarize("holdout")}};
await mkdir("reports/rank-correction-position-lab",{recursive:true});
await writeFile("reports/rank-correction-position-lab/latest.json",JSON.stringify(output,null,2)+"\n");
const md=["# TRIS · corrector con parámetros independientes por posición","",`CSV SHA-256: ${sha256}`,`Backtest V4: #${rows[0].drawId}–#${rows.at(-1)!.drawId} · ${rows.length} sorteos`,"","## Parámetros elegidos en discovery","", "| Posición | Ventana | Suavizado | Aciertos discovery | V4 discovery |","|---|---:|---:|---:|---:|",...selected.map(s=>`| ${s.position} | ${s.window} | ${s.priorStrength} | ${s.discoveryHits} | ${s.baselineDiscoveryHits} |`),"","## Resultado combinado","", "| Fase | Sorteos | Δ posicional | V4 integrales | Corregido | Δ integral |","|---|---:|---:|---:|---:|---:|",...["discovery","validation","holdout"].map(p=>{const x=composite[p];return `| ${p} | ${x.draws} | ${x.deltaPositionHits>0?"+":""}${x.deltaPositionHits} | ${x.baselineIntegralHits} | ${x.correctedIntegralHits} | ${x.deltaIntegralHits>0?"+":""}${x.deltaIntegralHits} |`}),"","## Resultado por posición","",...["discovery","validation","holdout"].flatMap(p=>[`### ${p}`,"","| Posición | Ventana | α | V4 Top5 | Corregido | Δ |","|---|---:|---:|---:|---:|---:|",...composite[p].positions.map((x:any)=>`| ${x.position} | ${x.window} | ${x.priorStrength} | ${x.baselineHits} | ${x.correctedHits} | ${x.delta>0?"+":""}${x.delta} |`),""]),"## Controles","- Selección de ventana y suavizado por posición solo con discovery.","- Cinco pares de parámetros congelados antes de validation y holdout.","- Bloques temporales de 40; cada corrector se entrena exclusivamente con sorteos anteriores.","- V4 no se modifica. Este experimento es una capa de investigación externa.","- Se reportan Top 5 e integral; ninguna tasa es una probabilidad calibrada ni garantía."].join("\n");
await writeFile("reports/rank-correction-position-lab/latest.md",md+"\n");
console.log(md);

