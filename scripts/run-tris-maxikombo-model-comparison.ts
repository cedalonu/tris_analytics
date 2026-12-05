import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

type Draw={drawId:number;digits:number[]};
type Row={drawId:number;actual:number[];rankings:number[][]};
const SOURCE="https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const TRAIN=1000,TEST=300,WARMUP=82,REFRESH=40;
const WINDOWS=[100,300,1000], ALPHAS=[10,50];

function parseCsv(raw:string):Draw[]{
 const lines=raw.trim().split(/\r?\n/),headers=lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,""));
 const drawCol=["CONCURSO","SORTEO","NUMERO DE SORTEO","numero de sorteo"].map(x=>headers.findIndex(h=>h.toUpperCase()===x.toUpperCase())).find(i=>i>=0)??-1;
 const pos=["R1","R2","R3","R4","R5"].map(k=>headers.findIndex(h=>h.toUpperCase()===k));
 if(drawCol<0||pos.some(i=>i<0))throw Error("Encabezados CSV no reconocidos: "+headers.join("|"));
 return lines.slice(1).map(line=>{const c=line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));return{drawId:Number(c[drawCol]),digits:pos.map(i=>Number(c[i]))};})
 .filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
}
type Acc={n:number;brier:number;log:number;top1:number;top3:number;top5:number;bins:{n:number;p:number;hit:number}[]};
const fresh=():Acc=>({n:0,brier:0,log:0,top1:0,top3:0,top5:0,bins:Array.from({length:10},()=>({n:0,p:0,hit:0}))});
function add(a:Acc,probs:number[],ranking:number[],actual:number){
 a.n++;let b=0;for(let d=0;d<10;d++)b+=(probs[d]-(d===actual?1:0))**2;a.brier+=b;a.log-=Math.log(Math.max(1e-15,probs[actual]));
 const at=ranking.indexOf(actual);if(at===0)a.top1++;if(at<3)a.top3++;if(at<5)a.top5++;
 for(let d=0;d<10;d++){const p=Math.max(0,Math.min(.999999,probs[d])),bin=a.bins[Math.min(9,Math.floor(p*10))];bin.n++;bin.p+=p;if(d===actual)bin.hit++;}
}
function summary(a:Acc){const ece=a.bins.reduce((s,b)=>s+(b.n/a.n)*(b.n?Math.abs(b.p/b.n-b.hit/b.n):0),0);return{n:a.n,brier:a.brier/a.n,logLoss:a.log/a.n,top1:a.top1/a.n,top3:a.top3/a.n,top5:a.top5/a.n,ece};}
type Model={id:string;window:number;alpha:number;position:number;acc:Acc;first:Acc;second:Acc};
function rankFromScores(scores:number[]){return Array.from({length:10},(_,d)=>d).sort((a,b)=>scores[b]-scores[a]||a-b);}
function norm(scores:number[]){const sum=scores.reduce((a,b)=>a+b,0);return scores.map(x=>x/sum);}
function fit(rows:Row[],p:number,window:number,alpha:number){
 const train=rows.slice(-window);if(!train.length)throw Error("Ventana vacía");
 const freq=Array(10).fill(0),op=Array.from({length:10},()=>Array(10).fill(0)),hit=Array.from({length:10},()=>Array(10).fill(0)),rankHit=Array(10).fill(0),rankN=Array(10).fill(0);
 for(const r of train){freq[r.actual[p]]++;for(let k=0;k<10;k++){const d=r.rankings[p][k];op[d][k]++;rankN[k]++;if(r.actual[p]===d){hit[d][k]++;rankHit[k]++;}}}
 const base=freq.map(n=>(n+alpha/10)/(train.length+alpha));
 const interaction=Array.from({length:10},(_,d)=>{const vals=Array(10).fill(0);for(let k=0;k<10;k++)vals[k]=(hit[d][k]+alpha*base[d])/(op[d][k]+alpha);return vals;});
 const rankScore=rankHit.map((n,k)=>(n+alpha/10)/(rankN[k]+alpha));
 return {base,interaction,rankScore};
}
async function main(){
 const response=await fetch(SOURCE,{cache:"no-store"});if(!response.ok)throw Error("CSV HTTP "+response.status);
 const csv=await response.text(),sha=createHash("sha256").update(csv).digest("hex"),draws=parseCsv(csv),needed=TRAIN+TEST;
 if(draws.length<needed+WARMUP)throw Error("Historial insuficiente: "+draws.length);
 const targets=draws.slice(-TEST);for(let i=1;i<targets.length;i++)if(targets[i].drawId!==targets[i-1].drawId+1)throw Error("Ventana de evaluación no consecutiva");
 const input=draws.slice(-(needed+WARMUP));
 const report=buildV4Report(input,3,3,needed,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(!Array.isArray(report?.backtest)||report.backtest.length!==needed)throw Error("V4 backtest incompleto");
 const rows=report.backtest as Row[];
 const ids=["uniform","frequency-100","frequency-300","frequency-1000","rank-only-100","rank-only-300","rank-only-1000",...WINDOWS.flatMap(w=>ALPHAS.map(a=>`interaction-${w}-a${a}`))];
 const stats:Record<string,Acc[]>=Object.fromEntries(ids.map(id=>[id,Array.from({length:5},fresh)]));
 const halves:Record<string,{first:Acc[];second:Acc[]}>=Object.fromEntries(ids.map(id=>[id,{first:Array.from({length:5},fresh),second:Array.from({length:5},fresh)}]));
 for(let t=0;t<TEST;t++){
  const row=rows[TRAIN+t],truth=targets[t].digits;
  for(let p=0;p<5;p++){
   const u=Array(10).fill(.1);add(stats.uniform[p],u,row.rankings[p],truth[p]);
   for(const w of WINDOWS){
    const trainRows=rows.slice(Math.max(0,TRAIN+t-w),TRAIN+t);
    const fitted=fit(trainRows,p,w,10);
    const freqRank=rankFromScores(fitted.base),freqProb=norm(fitted.base);
    const rankRaw=row.rankings[p],rankProb=Array(10).fill(0);rankRaw.forEach((d,k)=>rankProb[d]=fitted.rankScore[k]);const rankNorm=norm(rankProb);
    add(stats[`frequency-${w}`][p],freqProb,freqRank,truth[p]);
    add(stats[`rank-only-${w}`][p],rankNorm,rankRaw,truth[p]);
    for(const alpha of ALPHAS){
     const f=fit(trainRows,p,w,alpha),scores=Array.from({length:10},(_,d)=>f.interaction[d][row.rankings[p].indexOf(d)]);
     const prob=norm(scores),rank=rankFromScores(scores),id=`interaction-${w}-a${alpha}`;
     add(stats[id][p],prob,rank,truth[p]);
    }
   }
  }
  const half=t<150?"first":"second";
  for(const id of ids)for(let p=0;p<5;p++){
   const a=halves[id][half][p],all=stats[id][p];
   // Accumulate this draw independently by replaying the same prediction.
   if(id==="uniform")add(a,Array(10).fill(.1),row.rankings[p],truth[p]);
   else{
    const w=Number(id.split("-")[1]),trainRows=rows.slice(Math.max(0,TRAIN+t-w),TRAIN+t),f=fit(trainRows,p,w,Number(id.match(/a(\d+)/)?.[1]??10));
    if(id.startsWith("frequency")){add(a,norm(f.base),rankFromScores(f.base),truth[p]);}
    else if(id.startsWith("rank-only")){const q=Array(10).fill(0);row.rankings[p].forEach((d,k)=>q[d]=f.rankScore[k]);add(a,norm(q),row.rankings[p],truth[p]);}
    else{const q=norm(Array.from({length:10},(_,d)=>f.interaction[d][row.rankings[p].indexOf(d)]));add(a,q,rankFromScores(q),truth[p]);}
   }
  }
 }
 const summarizeModel=(id:string)=>{const byPosition=stats[id].map((a,p)=>({position:"R"+(p+1),...summary(a)}));const combined=fresh();for(const a of stats[id]){combined.n+=a.n;combined.brier+=a.brier;combined.log+=a.log;combined.top1+=a.top1;combined.top3+=a.top3;combined.top5+=a.top5;for(let b=0;b<10;b++){combined.bins[b].n+=a.bins[b].n;combined.bins[b].p+=a.bins[b].p;combined.bins[b].hit+=a.bins[b].hit;}}const combineHalf=(key:"first"|"second")=>{const c=fresh();for(const a of halves[id][key]){c.n+=a.n;c.brier+=a.brier;c.log+=a.log;c.top1+=a.top1;c.top3+=a.top3;c.top5+=a.top5;}return summary(c);};return{id,overall:summary(combined),first150:combineHalf("first"),last150:combineHalf("second"),byPosition};};
 const results=ids.map(summarizeModel);
 const output={study:"Maxi Kombo · comparación de modelos de probabilidad por posición",sourceSha256:sha,firstDrawId:targets[0].drawId,lastDrawId:targets.at(-1)!.drawId,evaluatedDraws:TEST,developmentDraws:150,confirmationDraws:150,initialHistory:TRAIN,refresh:"Cada sorteo se estima con la ventana inmediatamente anterior; sin información futura.",models:results,criteria:"Uniforme como referencia; frecuencia marginal; eficacia por rango; interacción dígito-rango con suavizado. La segunda mitad sirve como confirmación temporal, no como garantía de generalización."};
 await writeFile("tris-maxikombo-model-comparison.json",JSON.stringify(output,null,2)+"\n");console.log(JSON.stringify(output,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
