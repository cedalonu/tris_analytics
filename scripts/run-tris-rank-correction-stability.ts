import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildV4Report} from "../src/HybridV4Panel";

const raw=await readFile(process.argv[2]??"data/canonical/Tris.csv","utf8");
const imported=importTrisCsv(raw);
if(imported.validation.errors.length||imported.validation.warnings.some(x=>x.startsWith("draw gap "))) throw new Error("CSV canónico inválido.");
const draws=[...imported.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const report=buildV4Report(draws as any,3,5,5000) as any;
const rows=report.backtest as Array<{drawId:number;actual:number[];rankings:number[][]}>;
const selected=[{w:100,a:20},{w:100,a:50},{w:300,a:50},{w:1000,a:20},{w:100,a:5}];
const maxW=1000,block=40,startAt=maxW;
const rankCounts=Array.from({length:5},()=>Array.from({length:10},()=>({opportunities:0,hits:0})));
const blockRows:Array<any>=[];
for(let start=startAt;start+block<=rows.length;start+=block){
 const test=rows.slice(start,start+block),stats=Array.from({length:5},()=>({base:0,corr:0}));
 const perPosition:any[]=[];
 for(let p=0;p<5;p++){
  const {w,a}=selected[p],train=rows.slice(start-w,start);
  const opp=Array.from({length:10},()=>Array(10).fill(0)),hit=Array.from({length:10},()=>Array(10).fill(0)),base=Array(10).fill(0);
  for(const tr of train){base[tr.actual[p]]++;for(let d=0;d<10;d++){const r=tr.rankings[p].indexOf(d);opp[d][r]++;if(tr.actual[p]===d)hit[d][r]++;}}
  let baseHits=0,corrHits=0;
  for(const row of test){
   const actual=row.actual[p],ranking=row.rankings[p],r=ranking.indexOf(actual);
   for(let rank=0;rank<10;rank++){const digit=ranking[rank];rankCounts[p][rank].opportunities++;if(digit===actual)rankCounts[p][rank].hits++;}
   const sorted=ranking.map((digit,idx)=>({digit,idx,score:(hit[digit][idx]+a*(base[digit]/w))/(opp[digit][idx]+a)})).sort((x,y)=>y.score-x.score||x.idx-y.idx||x.digit-y.digit);
   if(r<5)baseHits++;
   if(sorted.findIndex(x=>x.digit===actual)<5)corrHits++;
  }
  stats[p]={base:baseHits,corr:corrHits};
  perPosition.push({position:"R"+(p+1),baseline:baseHits,corrected:corrHits,delta:corrHits-baseHits});
 }
 const bIntegral=test.filter(row=>row.rankings.every((ranking,p)=>ranking.indexOf(row.actual[p])<5)).length;
 let cIntegral=0;
 for(const row of test){
  let all=true;
  for(let p=0;p<5;p++){
   const {w,a}=selected[p],train=rows.slice(start-w,start),opp=Array.from({length:10},()=>Array(10).fill(0)),hit=Array.from({length:10},()=>Array(10).fill(0)),base=Array(10).fill(0);
   for(const tr of train){base[tr.actual[p]]++;for(let d=0;d<10;d++){const r=tr.rankings[p].indexOf(d);opp[d][r]++;if(tr.actual[p]===d)hit[d][r]++;}}
   const actual=row.actual[p],ranking=row.rankings[p];
   const sorted=ranking.map((digit,idx)=>({digit,idx,score:(hit[digit][idx]+a*(base[digit]/w))/(opp[digit][idx]+a)})).sort((x,y)=>y.score-x.score||x.idx-y.idx||x.digit-y.digit);
   if(sorted.findIndex(x=>x.digit===actual)>=5)all=false;
  }
  if(all)cIntegral++;
 }
 blockRows.push({firstDraw:test[0].drawId,lastDraw:test.at(-1)!.drawId,positions:perPosition,baselineIntegral:bIntegral,correctedIntegral:cIntegral,deltaIntegral:cIntegral-bIntegral});
}
const hold=blockRows.slice(-20),summary=(p:number)=>{const xs=blockRows.map(b=>b.positions[p].delta);return {position:"R"+(p+1),totalDelta:xs.reduce((a,b)=>a+b,0),winningBlocks:xs.filter(x=>x>0).length,losingBlocks:xs.filter(x=>x<0).length,tiedBlocks:xs.filter(x=>x===0).length,holdoutDelta:hold.reduce((s,b)=>s+b.positions[p].delta,0),holdoutWinningBlocks:hold.filter(b=>b.positions[p].delta>0).length,holdoutLosingBlocks:hold.filter(b=>b.positions[p].delta<0).length};};
const ranks=rankCounts.map((arr,p)=>({position:"R"+(p+1),ranks:arr.map((x,r)=>({rank:r+1,opportunities:x.opportunities,hits:x.hits,rate:x.opportunities?x.hits/x.opportunities:0}))}));
const integral={blocks:blockRows.length,baseline:blockRows.reduce((s,b)=>s+b.baselineIntegral,0),corrected:blockRows.reduce((s,b)=>s+b.correctedIntegral,0),delta:blockRows.reduce((s,b)=>s+b.deltaIntegral,0),winningBlocks:blockRows.filter(b=>b.deltaIntegral>0).length,losingBlocks:blockRows.filter(b=>b.deltaIntegral<0).length,tiedBlocks:blockRows.filter(b=>b.deltaIntegral===0).length,holdout:{baseline:hold.reduce((s,b)=>s+b.baselineIntegral,0),corrected:hold.reduce((s,b)=>s+b.correctedIntegral,0),delta:hold.reduce((s,b)=>s+b.deltaIntegral,0),winningBlocks:hold.filter(b=>b.deltaIntegral>0).length,losingBlocks:hold.filter(b=>b.deltaIntegral<0).length}};
const out={experiment:"rank-correction temporal stability and rank utility v1",generatedAt:new Date().toISOString(),source:{sha256:createHash("sha256").update(raw).digest("hex"),validDraws:draws.length,backtestDraws:rows.length,evaluatedDraws:blockRows.length*block,firstDraw:rows[0].drawId,lastDraw:rows.at(-1)!.drawId},fixedParameters:selected.map((x,p)=>({position:"R"+(p+1),window:x.w,priorStrength:x.a})),design:{blockSize:block,blocks:blockRows.length,holdoutBlocks:20,holdoutDraws:hold.length*block,selection:"Parameters frozen from the previous discovery-only position lab; no retuning."},integral,positions:Array.from({length:5},(_,p)=>summary(p)),rankEffectiveness:ranks,blocks:blockRows};
await mkdir("reports/rank-correction-stability",{recursive:true});
await writeFile("reports/rank-correction-stability/latest.json",JSON.stringify(out,null,2)+"\\n");
const md=["# TRIS · estabilidad temporal y utilidad del puesto","",`CSV SHA-256: ${out.source.sha256}`,`Backtest V4: #${out.source.firstDraw}–#${out.source.lastDraw} · ${rows.length} sorteos; evaluación efectiva: ${out.source.evaluatedDraws} (se reservan 1,000 para calentamiento)`,"","## Parámetros congelados","","| Posición | Ventana | Suavizado |","|---|---:|---:|",...out.fixedParameters.map(x=>`| ${x.position} | ${x.window} | ${x.priorStrength} |`),"","## Acierto integral por bloques","","| Métrica | Total | Holdout (20 bloques) |","|---|---:|---:|",`| V4 | ${integral.baseline} | ${integral.holdout.baseline} |`,`| Corrector | ${integral.corrected} | ${integral.holdout.corrected} |`,`| Diferencia | ${integral.delta} | ${integral.holdout.delta} |`,`| Bloques ganados/perdidos | ${integral.winningBlocks}/${integral.losingBlocks} | ${integral.holdout.winningBlocks}/${integral.holdout.losingBlocks} |`,"","## Estabilidad por posición","","| Posición | Δ total | Bloques +/−/= | Δ holdout | Holdout +/− |","|---|---:|---:|---:|---:|",...out.positions.map(x=>`| ${x.position} | ${x.totalDelta} | ${x.winningBlocks}/${x.losingBlocks}/${x.tiedBlocks} | ${x.holdoutDelta} | ${x.holdoutWinningBlocks}/${x.holdoutLosingBlocks} |`),"","## Eficacia según puesto original","","| Posición | Puesto | Oportunidades | Aciertos | Tasa |","|---|---:|---:|---:|---:|",...ranks.flatMap(x=>x.ranks.map(r=>`| ${x.position} | ${r.rank} | ${r.opportunities} | ${r.hits} | ${(r.rate*100).toFixed(2)}% |`)),"","## Lectura","- Los parámetros se congelan desde discovery; este laboratorio no los vuelve a seleccionar.","- El holdout corresponde a los últimos 20 bloques, sin ajuste retrospectivo.","- La utilidad del puesto original se mide sobre los 5,000 sorteos reconstruidos.","- No modifica V4 ni el ledger prospectivo."].join("\\n");
await writeFile("reports/rank-correction-stability/latest.md",md+"\\n");
console.log(md);
