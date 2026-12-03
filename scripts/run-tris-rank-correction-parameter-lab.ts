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
if(!rows?.length) throw new Error("No se pudo reconstruir el backtest V4.");
for(const row of rows) for(let p=0;p<5;p++) if(row.rankings[p]?.length!==10||new Set(row.rankings[p]).size!==10||!row.rankings[p].includes(row.actual[p])) throw new Error("Ranking inválido en #"+row.drawId+" R"+(p+1));

const windows=[100,300,500,1000],priors=[5,20,50],blockSize=40,maxWindow=Math.max(...windows);
const foldStarts=Array.from({length:Math.floor((rows.length-maxWindow)/blockSize)},(_,i)=>maxWindow+i*blockSize).filter(s=>s+blockSize<=rows.length);
if(foldStarts.length<10) throw new Error("Histórico insuficiente para separar fases.");
const discoveryEnd=Math.floor(foldStarts.length*.6),validationEnd=Math.floor(foldStarts.length*.8);
const phaseOf=(i:number)=>i<discoveryEnd?"discovery":i<validationEnd?"validation":"holdout";
type Metric={phase:string;window:number;prior:number;folds:number;draws:number;positionHits:number[];integralHits:number;baselinePositionHits:number[];baselineIntegralHits:number;meanActualRank:number[];meanCorrectedRank:number[]};
const metrics=new Map<string,Metric>();
for(const w of windows) for(const prior of priors) for(const phase of ["discovery","validation","holdout"]) metrics.set(w+"-"+prior+"-"+phase,{phase,window:w,prior,folds:0,draws:0,positionHits:[0,0,0,0,0],integralHits:0,baselinePositionHits:[0,0,0,0,0],baselineIntegralHits:0,meanActualRank:[0,0,0,0,0],meanCorrectedRank:[0,0,0,0,0]});

for(let fi=0;fi<foldStarts.length;fi++){
 const start=foldStarts[fi],phase=phaseOf(fi),test=rows.slice(start,start+blockSize);
 for(const w of windows){
  const train=rows.slice(start-w,start);
  for(const prior of priors){
   const opp=Array.from({length:5},()=>Array.from({length:10},()=>Array(10).fill(0)));
   const hit=Array.from({length:5},()=>Array.from({length:10},()=>Array(10).fill(0)));
   const base=Array.from({length:5},()=>Array(10).fill(0));
   for(const tr of train) for(let p=0;p<5;p++){
    base[p][tr.actual[p]]++;
    for(let d=0;d<10;d++){const r=tr.rankings[p].indexOf(d);opp[p][d][r]++;if(tr.actual[p]===d)hit[p][d][r]++;}
   }
   const m=metrics.get(w+"-"+prior+"-"+phase)!;m.folds++;
   for(const row of test){
    let allBase=true,allCorrected=true;
    for(let p=0;p<5;p++){
     const baseRank=row.rankings[p].indexOf(row.actual[p])+1;
     const scored=row.rankings[p].map((digit,originalIndex)=>{
      const exposure=opp[p][digit][originalIndex],rate=base[p][digit]/w;
      return {digit,score:(hit[p][digit][originalIndex]+prior*rate)/(exposure+prior),originalIndex};
     }).sort((a,b)=>b.score-a.score||a.originalIndex-b.originalIndex||a.digit-b.digit);
     const correctedRank=scored.findIndex(x=>x.digit===row.actual[p])+1;
     const b=baseRank<=5,c=correctedRank<=5;
     if(b)m.baselinePositionHits[p]++;else allBase=false;
     if(c)m.positionHits[p]++;else allCorrected=false;
     m.meanActualRank[p]+=baseRank;m.meanCorrectedRank[p]+=correctedRank;
    }
    if(allBase)m.baselineIntegralHits++;
    if(allCorrected)m.integralHits++;
    m.draws++;
   }
  }
 }
}
const summarize=(m:Metric)=>({...m,positionRates:m.positionHits.map(x=>100*x/m.draws),baselinePositionRates:m.baselinePositionHits.map(x=>100*x/m.draws),integralRate:100*m.integralHits/m.draws,baselineIntegralRate:100*m.baselineIntegralHits/m.draws,meanActualRank:m.meanActualRank.map(x=>x/m.draws),meanCorrectedRank:m.meanCorrectedRank.map(x=>x/m.draws),deltaPositionHits:m.positionHits.reduce((a,b)=>a+b,0)-m.baselinePositionHits.reduce((a,b)=>a+b,0),deltaIntegralHits:m.integralHits-m.baselineIntegralHits});
const all=[...metrics.values()].map(summarize);
const discovery=all.filter(x=>x.phase==="discovery").sort((a,b)=>b.positionHits.reduce((s:number,v:number)=>s+v,0)-a.positionHits.reduce((s:number,v:number)=>s+v,0)||b.integralHits-a.integralHits||a.window-b.window||a.prior-b.prior);
const selected=discovery[0];
const chosen=all.filter(x=>x.window===selected.window&&x.prior===selected.prior);
const sha256=createHash("sha256").update(raw).digest("hex");
const output={experiment:"rank-correction parameter lab v1",generatedAt:new Date().toISOString(),source:{file,sha256,validDraws:draws.length,backtestDraws:rows.length,firstDraw:rows[0].drawId,lastDraw:rows.at(-1)!.drawId},design:{windows,priorStrengths:priors,blockSize,folds:foldStarts.length,phases:{discovery:discoveryEnd,validation:validationEnd-discoveryEnd,holdout:foldStarts.length-validationEnd},method:"Each 40-draw test block is frozen using only the immediately preceding W draws. The digit×rank hit rate is smoothed toward that digit's base frequency with prior strength alpha. Configurations are selected only on discovery; validation and holdout are reported untouched."},selectedOnDiscovery:{window:selected.window,priorStrength:selected.prior,discovery:selected,validation:chosen.find(x=>x.phase==="validation"),holdout:chosen.find(x=>x.phase==="holdout")},topDiscovery:discovery.slice(0,5),allConfigurations:all};
await mkdir("reports/rank-correction-parameter-lab",{recursive:true});
await writeFile("reports/rank-correction-parameter-lab/latest.json",JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>x.toFixed(2)+"%";
const md=["# TRIS · laboratorio histórico de parámetros del corrector","",`CSV: ${file} · SHA-256: ${sha256}`,`Backtest V4: #${rows[0].drawId}–#${rows.at(-1)!.drawId} · ${rows.length} sorteos`,"",`Selección exclusiva en discovery: ventana ${selected.window}, suavizado ${selected.prior}.`,"","| Fase | Sorteos | V4 aciertos posicionales | Corregido | Diferencia | V4 integrales | Corregido | Diferencia |","|---|---:|---:|---:|---:|---:|---:|---:|",...chosen.map(x=>`| ${x.phase} | ${x.draws} | ${x.baselinePositionHits.reduce((a:number,b:number)=>a+b,0)} | ${x.positionHits.reduce((a:number,b:number)=>a+b,0)} | ${x.deltaPositionHits>0?"+":""}${x.deltaPositionHits} | ${x.baselineIntegralHits} | ${x.integralHits} | ${x.deltaIntegralHits>0?"+":""}${x.deltaIntegralHits} |`),"","## Resultado por posición del parámetro elegido","","| Fase | Posición | V4 Top 5 | Corregido | Diferencia | Rango medio real V4 → corregido |","|---|---|---:|---:|---:|---:|",...chosen.flatMap(x=>x.positionHits.map((h:number,p:number)=>`| ${x.phase} | R${p+1} | ${x.baselinePositionHits[p]}/${x.draws} (${pct(x.baselinePositionRates[p])}) | ${h}/${x.draws} (${pct(x.positionRates[p])}) | ${h-x.baselinePositionHits[p]>0?"+":""}${h-x.baselinePositionHits[p]} | ${x.meanActualRank[p].toFixed(2)} → ${x.meanCorrectedRank[p].toFixed(2)} |`)),"","## Cinco mejores configuraciones en discovery","","| Ventana | Suavizado | Discovery Δ posicional | Discovery Δ integral |","|---:|---:|---:|---:|",...discovery.slice(0,5).map(x=>`| ${x.window} | ${x.prior} | ${x.deltaPositionHits>0?"+":""}${x.deltaPositionHits} | ${x.deltaIntegralHits>0?"+":""}${x.deltaIntegralHits} |`),"","## Salvaguardas","- Ningún sorteo se usa para entrenar su propio corrector.","- Cada bloque de prueba se corrige con una calibración congelada anterior al bloque.","- La configuración se elige únicamente con discovery; validation y holdout no participan en la selección.","- V4 permanece intacta; esto evalúa una capa externa de reordenamiento.","- Las tasas son cobertura histórica de Top 5, no probabilidades calibradas ni garantías futuras."].join("\n");
await writeFile("reports/rank-correction-parameter-lab/latest.md",md+"\n");
console.log(md);
