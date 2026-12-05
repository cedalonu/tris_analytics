import { appendFile, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";
import { buildIntegratedPosition, INTEGRATED_POOL_IDS } from "../src/research/contour-equilibrium-integration";

type Draw={drawId:number;digits:number[]};
type BaseRow={drawId:number;result:string;actual:number[];rankings:number[][]};
const SOURCE="https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const CONSENSUS_POOL_IDS=INTEGRATED_POOL_IDS.filter(id=>id!=="frequency");
const TRAIN=1000,BLOCK=30,POOL_SIZE=5,V4_POOL_SIZE=3,BUDGET=5;
const CONFIG=[{window:100,priorStrength:20},{window:100,priorStrength:50},{window:300,priorStrength:50},{window:1000,priorStrength:20},{window:100,priorStrength:5}];
const LABELS:Record<string,string>={frequency:"Frecuencia","long-absence":"Ausencia larga","short-absence":"Ausencia corta",balanced:"Balanceado","recent-frequency":"Frecuencia reciente","balanced-80-20":"Balance 20/80","balanced-70-30":"Balance 30/70",final:"Final",p2:"Pool 2",p3:"Pool 3",p4:"Pool 4",p5:"Pool 5",p6:"Pool 6",p7:"Pool 7"};
const MODES=[
{slots:[0,1,2,3,4],actual:[0,1,2,3,4],prize:1000},{slots:[0,1,2,3,4],actual:[4,3,2,1,0],prize:1000},
{slots:[0,1,2,3],actual:[0,1,2,3],prize:100},{slots:[1,2,3,4],actual:[1,2,3,4],prize:100},
{slots:[0,1,2,3],actual:[4,3,2,1],prize:100},{slots:[0,1,3,4],actual:[0,1,3,4],prize:100},
{slots:[0,1,2],actual:[0,1,2],prize:10},{slots:[1,2,3],actual:[1,2,3],prize:10},
{slots:[2,3,4],actual:[2,3,4],prize:10},{slots:[0,1,2],actual:[2,1,0],prize:10},
{slots:[0,2,4],actual:[0,2,4],prize:10},
{slots:[0,1],actual:[0,1],prize:6},{slots:[0,1],actual:[1,0],prize:6},
{slots:[1,2],actual:[1,2],prize:6},{slots:[2,3],actual:[2,3],prize:6},
{slots:[3,4],actual:[3,4],prize:6},{slots:[3,4],actual:[4,3],prize:6},
{slots:[0,4],actual:[0,4],prize:6},
{slots:[0],actual:[0],prize:.6},{slots:[1],actual:[1],prize:.6},
{slots:[2],actual:[2],prize:.6},{slots:[3],actual:[3],prize:.6},{slots:[4],actual:[4],prize:.6}
];
function parseCsv(raw:string):Draw[]{const lines=raw.trim().split(/\r?\n/),h=lines[0].split(","),ix=(s:string)=>h.indexOf(s);return lines.slice(1).map(line=>{const c=line.split(",");return{drawId:Number(c[ix("CONCURSO")]),digits:["R1","R2","R3","R4","R5"].map(k=>Number(c[ix(k)]))};}).filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);}
function calibrate(rows:BaseRow[],p:number):number[][]{const cfg=CONFIG[p],train=rows.slice(-cfg.window);if(train.length!==cfg.window)throw Error("V5 sin historial suficiente R"+(p+1));const op=Array.from({length:10},()=>Array(10).fill(0)),hit=Array.from({length:10},()=>Array(10).fill(0)),base=Array(10).fill(0);for(const row of train){base[row.actual[p]]++;for(let r=0;r<10;r++){const d=row.rankings[p][r];op[d][r]++;if(row.actual[p]===d)hit[d][r]++;}}return Array.from({length:10},(_,d)=>Array.from({length:10},(_,r)=>(hit[d][r]+cfg.priorStrength*base[d]/cfg.window)/(op[d][r]+cfg.priorStrength)));}
function correct(r:number[],s:number[][]):number[]{return r.map((d,i)=>({d,i,s:s[d][i]})).sort((a,b)=>b.s-a.s||a.i-b.i||a.d-b.d).map(x=>x.d);}
function scores(r:Record<string,number[][]>,p:number,w:Record<string,number>|null):number[]{const s=Array(10).fill(0);for(const id of CONSENSUS_POOL_IDS){const wt=w?w[id]:1/CONSENSUS_POOL_IDS.length;r[id][p].forEach((d,i)=>s[d]+=wt*(10-i)/10);}return s;}
function order(s:number[]):number[]{return s.map((v,d)=>({v,d})).sort((a,b)=>b.v-a.v||a.d-b.d).map(x=>x.d);}
function grossForBlock(draws:Draw[],start:number,pred:Record<string,number[][][]>):Record<string,number>{const gross=Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,0])) as Record<string,number>;for(let t=0;t<BLOCK;t++){const actual=draws[start+t].digits;for(const id of CONSENSUS_POOL_IDS){const cand=pred[id][t].map(r=>r.slice(0,5));for(const m of MODES)if(m.slots.every((slot,i)=>cand[slot].includes(actual[m.actual[i]])))gross[id]+=m.prize;}}return gross;}
function grossByPositionForBlock(draws:Draw[],pred:Record<string,number[][][]>):Record<string,number[]>{const gross=Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,Array(5).fill(0)])) as Record<string,number[]>;for(let t=0;t<BLOCK;t++){const actual=draws[t].digits;for(const id of CONSENSUS_POOL_IDS){const cand=pred[id][t].map(r=>r.slice(0,5));for(const m of MODES)if(m.slots.every((slot,i)=>cand[slot].includes(actual[m.actual[i]]))){const share=m.prize/m.slots.length;for(const slot of m.slots)gross[id][slot]+=share;}}}return gross;}
function evaluate(actual:number[][],models:Record<string,number[][][]>){const out:Record<string,any>={};for(const [id,byDraw] of Object.entries(models)){const pos=Array.from({length:5},()=>({top1:0,top3:0,top5:0}));let integral=0;for(let t=0;t<actual.length;t++){let all=true;for(let p=0;p<5;p++){const r=byDraw[t][p],a=actual[t][p];pos[p].top1+=Number(r[0]===a);pos[p].top3+=Number(r.slice(0,3).includes(a));pos[p].top5+=Number(r.slice(0,5).includes(a));all=all&&r.slice(0,5).includes(a);}integral+=Number(all);}out[id]={byPosition:pos,top5PositionHits:pos.reduce((n,x)=>n+x.top5,0),integralHits:integral};}return out;}
async function main(){
const res=await fetch(SOURCE,{cache:"no-store"});if(!res.ok)throw Error("Tris.csv HTTP "+res.status);const csv=await res.text();const sourceSha256=createHash("sha256").update(csv,"utf8").digest("hex");const draws=parseCsv(csv);const needed=TRAIN+2*BLOCK;if(draws.length<needed+82)throw Error("Historial insuficiente.");const first=draws.slice(-2*BLOCK);for(let i=1;i<first.length;i++)if(first[i].drawId!==first[i-1].drawId+1)throw Error("Los 60 concursos no son consecutivos.");
const base=buildV4Report(draws,V4_POOL_SIZE,BUDGET,needed,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;if(!base||base.backtest.length!==needed)throw Error("V4 no devolvió 1,060 rankings.");const rows=base.backtest as BaseRow[];
let calibration=Array.from({length:5},(_,p)=>calibrate(rows.slice(0,TRAIN),p));
const poolPred:Record<string,number[][][]>={};for(const id of CONSENSUS_POOL_IDS)poolPred[id]=[];
const frequencyPred:number[][][]=[];
const v5Pred:number[][][]=[];
const frozenV5Rows:{targetDrawId:number;createdFromDrawId:number;rankings:number[][]}[]=[];
for(let t=0;t<2*BLOCK;t++){
 const history=draws.slice(0,draws.length-2*BLOCK+t),pool:Record<string,number[][]>={},frequency=Array.from({length:5},()=>[] as number[]);
 for(let p=0;p<5;p++){
  const built=buildIntegratedPosition(history.map(d=>d.digits[p] as any),p as any,POOL_SIZE);
  for(const id of CONSENSUS_POOL_IDS)(pool[id]??=[[],[],[],[],[]])[p]=built.pools[id];
  frequency[p]=built.pools.frequency;
 }
 for(const id of CONSENSUS_POOL_IDS)poolPred[id].push(pool[id]);
 frequencyPred.push(frequency);
 const frozenRankings=Array.from({length:5},(_,p)=>correct(rows[TRAIN+t].rankings[p],calibration[p]));
 v5Pred.push(frozenRankings);
 frozenV5Rows.push({targetDrawId:rows[TRAIN+t].drawId,createdFromDrawId:rows[TRAIN+t].drawId-1,rankings:frozenRankings.map(r=>r.slice())});
 // HybridV5.worker renews its calibration after each 40 frozen outputs.
 if((t+1)%40===0){
  const available=rows.slice(0,TRAIN+t+1).slice(-TRAIN);
  calibration=Array.from({length:5},(_,p)=>calibrate(available,p));
 }
}
const v5FrozenInput={schema:"tris-v5-frozen-rankings-v1",source:"HybridV5.worker.ts rolling calibration protocol",sourceSha256,snapshotDrawCutoff:draws.at(-1)!.drawId,anchorTrainingDraws:TRAIN,calibrationRefreshEvery:40,configuration:CONFIG,firstTargetDrawId:frozenV5Rows[0].targetDrawId,lastTargetDrawId:frozenV5Rows.at(-1)!.targetDrawId,rows:frozenV5Rows};
await writeFile("tris-v5-frozen-input.json",JSON.stringify(v5FrozenInput,null,2)+"\n");
const frozenV5=JSON.parse(await readFile("tris-v5-frozen-input.json","utf8")) as typeof v5FrozenInput;
v5Pred.splice(0,v5Pred.length,...frozenV5.rows.map(row=>row.rankings));
const poolFrozenInput={schema:"tris-v6-13-pool-input-v1",sourceSha256,snapshotDrawCutoff:draws.at(-1)!.drawId,poolIds:CONSENSUS_POOL_IDS,drawIds:rows.slice(TRAIN,TRAIN+2*BLOCK).map(row=>row.drawId),pools:poolPred,frequency:frequencyPred};
await writeFile("tris-v6-13-pool-input.json",JSON.stringify(poolFrozenInput,null,2)+"\\n");
const frozenPools=JSON.parse(await readFile("tris-v6-13-pool-input.json","utf8")) as typeof poolFrozenInput;
for(const id of CONSENSUS_POOL_IDS)poolPred[id].splice(0,poolPred[id].length,...frozenPools.pools[id]);
frequencyPred.splice(0,frequencyPred.length,...frozenPools.frequency);

const trainDraws=draws.slice(-2*BLOCK,-BLOCK),testDraws=draws.slice(-BLOCK);
const trainingPred=Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,poolPred[id].slice(0,BLOCK)])) as Record<string,number[][][]>;
const financialGross=grossForBlock(trainDraws,0,trainingPred);
const total=Object.values(financialGross).reduce((a,b)=>a+b,0);if(total<=0)throw Error("No se generaron premios en bloque de calibración financiera.");
const weights=Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,financialGross[id]/total])) as Record<string,number>;
const positionFinancialGross=grossByPositionForBlock(trainDraws,trainingPred);
const positionWeights=Array.from({length:5},(_,p)=>{const sum=CONSENSUS_POOL_IDS.reduce((n,id)=>n+positionFinancialGross[id][p],0);return Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,sum>0?positionFinancialGross[id][p]/sum:1/CONSENSUS_POOL_IDS.length])) as Record<string,number>;});
const models:Record<string,number[][][]>={frequency:[],equalConsensus:[],weightedConsensus:[],positionWeightedConsensus:[],v5:[],v6:[],v6Position:[]};
for(let t=BLOCK;t<2*BLOCK;t++){const pool=Object.fromEntries(CONSENSUS_POOL_IDS.map(id=>[id,poolPred[id][t]])) as Record<string,number[][]>;const v5=v5Pred[t];const eq=Array.from({length:5},(_,p)=>order(scores(pool,p,null)));const wc=Array.from({length:5},(_,p)=>order(scores(pool,p,weights)));const pwc=Array.from({length:5},(_,p)=>order(scores(pool,p,positionWeights[p])));const v6=Array.from({length:5},(_,p)=>{const ps=scores(pool,p,weights),mx=Math.max(...ps),mn=Math.min(...ps),norm=ps.map(x=>mx>mn?(x-mn)/(mx-mn):.5),vs=Array(10).fill(0);v5[p].forEach((d,i)=>vs[d]=(10-i)/10);return order(vs.map((x,d)=>.5*x+.5*norm[d]));});models.frequency.push(frequencyPred[t]);models.equalConsensus.push(eq);const v6p=Array.from({length:5},(_,p)=>{const ps=scores(pool,p,positionWeights[p]),mx=Math.max(...ps),mn=Math.min(...ps),norm=ps.map(x=>mx>mn?(x-mn)/(mx-mn):.5),vs=Array(10).fill(0);v5[p].forEach((d,i)=>vs[d]=(10-i)/10);return order(vs.map((x,d)=>.5*x+.5*norm[d]));});models.weightedConsensus.push(wc);models.positionWeightedConsensus.push(pwc);models.v5.push(v5);models.v6.push(v6);models.v6Position.push(v6p);}
const actual=testDraws.map(d=>d.digits),results=evaluate(actual,models);
const v5PoolOverlap=CONSENSUS_POOL_IDS.map(id=>{
 let intersection=0,jaccard=0,bothHit=0,v5OnlyHit=0,poolOnlyHit=0,neitherHit=0;
 for(let t=BLOCK;t<2*BLOCK;t++)for(let p=0;p<5;p++){
  const a=new Set(v5Pred[t][p].slice(0,5)),b=new Set(poolPred[id][t][p].slice(0,5));
  const common=[...a].filter(d=>b.has(d)).length;intersection+=common;jaccard+=common/(a.size+b.size-common);
  const actualDigit=testDraws[t-BLOCK].digits[p],vh=a.has(actualDigit),ph=b.has(actualDigit);
  if(vh&&ph)bothHit++;else if(vh)v5OnlyHit++;else if(ph)poolOnlyHit++;else neitherHit++;
 }
 return {id,label:LABELS[id],meanTop5Intersection:intersection/150,meanJaccard:jaccard/150,bothHit,v5OnlyHit,poolOnlyHit,neitherHit};
});

const report={study:"V6 · consenso de 13 pools (Frecuencia excluida) · V5 congelado y validación temporal",sourceSha256,v5FrozenInputSha256:createHash("sha256").update(JSON.stringify(v5FrozenInput)).digest("hex"),v5FrozenInputSchema:v5FrozenInput.schema,poolFrozenInputSha256:createHash("sha256").update(JSON.stringify(poolFrozenInput)).digest("hex"),poolFrozenInputSchema:poolFrozenInput.schema,v5PoolOverlap,v5CalibrationRefreshEvery:40,weightTrainingDraws:BLOCK,weightTrainingFirst:trainDraws[0].drawId,weightTrainingLast:trainDraws.at(-1)!.drawId,testDraws:BLOCK,testFirst:testDraws[0].drawId,testLast:testDraws.at(-1)!.drawId,v5CalibrationDraws:TRAIN,financialWeightSource:"Premios MaxiCombo regulares obtenidos por cada uno de los 13 pools de consenso (excluida Frecuencia) en los 30 concursos inmediatamente anteriores al bloque de prueba; pesos normalizados y congelados antes del holdout.",financialGross,positionFinancialGross,totalGross:total,consensusPoolCount:CONSENSUS_POOL_IDS.length,consensusPoolIds:CONSENSUS_POOL_IDS,weights:CONSENSUS_POOL_IDS.map(id=>({id,label:LABELS[id],gross:financialGross[id],weight:weights[id]})),v6Rule:"50% score ordinal V5 corregido + 50% score ordinal de consenso financiero ponderado global; mezcla fija, no optimizada en holdout.",consensusDefinition:"Consenso de 13 pools; Frecuencia se excluye de todos los votos y ponderaciones y permanece únicamente como baseline independiente.",positionRule:"Pesos financieros separados por posición: cada premio de una modalidad acertada se distribuye equitativamente entre las posiciones que exige; pesos congelados antes del holdout. Se evalúa consenso posicional y mezcla 50/50 con V5.",methodology:"V5 se genera siguiendo el protocolo del worker real: calibración inicial con 1,000 rankings base y renovación cada 40 salidas; cada ranking V5 se congela en tris-v5-frozen-input.json y V6 consume exclusivamente ese archivo. Los 13 pools se calculan por separado; Frecuencia solo es benchmark. Los primeros 30 concursos calculan pesos financieros y los últimos 30 son holdout. Cada predicción usa solo historia previa.",results};
await writeFile("tris-v6-financial-signal-report.json",JSON.stringify(report,null,2)+"\n");
const names=Object.entries(results).map(([id,r]:[string,any])=>{const p=r.byPosition;return"| "+id+" | "+p.reduce((n,x)=>n+x.top1,0)+"/150 | "+p.reduce((n,x)=>n+x.top3,0)+"/150 | "+r.top5PositionHits+"/150 | "+r.integralHits+"/30 |";});
const per=Object.entries(results).flatMap(([id,r]:[string,any])=>r.byPosition.map((x:any,p:number)=>"| "+id+" | R"+(p+1)+" | "+x.top1+" | "+x.top3+" | "+x.top5+" |"));

const overlapRows=v5PoolOverlap.map(x=>"| "+x.label+" | "+x.meanTop5Intersection.toFixed(2)+"/5 | "+(x.meanJaccard*100).toFixed(1)+"% | "+x.bothHit+" | "+x.v5OnlyHit+" | "+x.poolOnlyHit+" | "+x.neitherHit+" |");
const wrows=report.weights.map(x=>"| "+x.label+" | $"+x.gross.toFixed(2)+" | "+(x.weight*100).toFixed(2)+"% |");
const md=["# V6 · validación temporal sin fuga de información","","Pesos: concursos #"+report.weightTrainingFirst+"–#"+report.weightTrainingLast+". Holdout: #"+report.testFirst+"–#"+report.testLast+". Calibración V5: "+TRAIN+" rankings anteriores.","","## Pesos congelados","| Pool | Premio regular | Peso |","|---|---:|---:|",...wrows,"","## Comparación","| Modelo | Top 1 | Top 3 | Top 5 | Integral Top 5 |","|---|---:|---:|---:|---:|",...names,"","## Solapamiento V5 vs cada pool (holdout)","| Pool | Intersección media Top 5 | Jaccard medio | Ambos aciertan | Solo V5 | Solo pool | Ninguno |","|---|---:|---:|---:|---:|---:|---:|",...overlapRows,"","## Pesos financieros por posición","| Pool | R1 | R2 | R3 | R4 | R5 |","|---|---:|---:|---:|---:|---:|",...CONSENSUS_POOL_IDS.map(id=>"| "+LABELS[id]+" | "+positionWeights.map(w=>(w[id]*100).toFixed(2)+"%").join(" | ")+" |"),"","## Por posición","| Modelo | Posición | Top 1 | Top 3 | Top 5 |","|---|---|---:|---:|---:|",...per,"","Pesos derivados solo del bloque previo. No se optimizó la mezcla en el bloque de prueba."].join("\n");
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,md+"\n");console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});