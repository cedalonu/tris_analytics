import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

type Draw={drawId:number;digits:number[]};
type Row={drawId:number;actual:number[];rankings:number[][]};
type Mode={id:string;pattern:string;payout:number};
type Combo={code:string;borda:number;payoutScore:number;modeScores:number[];rankSum:number};
const SOURCE="https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const EXPECTED_SHA="13e34071d9ec862c5a78b286448cdd5c5ffca1b2af15b8b2016ef29addaa1ebb";
const FIRST=36743,LAST=37042,TRAIN=1000,TEST=300,WARMUP=82;
const BUDGETS=[1,3,5,10,20],CAP=7485,TICKET_COST=3;
const MODES:Mode[]=[
{id:"D5",pattern:"12345",payout:3000},{id:"I5",pattern:"54321",payout:3000},
{id:"D4I",pattern:"1234X",payout:300},{id:"D4F",pattern:"X2345",payout:300},{id:"I4",pattern:"5432X",payout:300},{id:"D4E",pattern:"12X45",payout:300},
{id:"D3I",pattern:"123XX",payout:30},{id:"D3C",pattern:"X234X",payout:30},{id:"D3F",pattern:"XX345",payout:30},{id:"I3",pattern:"543XX",payout:30},{id:"D3N",pattern:"1X3X5",payout:30},
{id:"P2I",pattern:"12XXX",payout:18},{id:"IP2I",pattern:"21XXX",payout:18},{id:"P2LI",pattern:"X23XX",payout:18},{id:"P2LD",pattern:"XX34X",payout:18},{id:"P2F",pattern:"XXX45",payout:18},{id:"IP2F",pattern:"XXX54",payout:18},{id:"PL",pattern:"1XXX5",payout:1.8},
{id:"DIG1",pattern:"1XXXX",payout:1.8},{id:"DIG2",pattern:"X2XXX",payout:1.8},{id:"DIG3",pattern:"XX3XX",payout:1.8},{id:"DIG4",pattern:"XXX4X",payout:1.8},{id:"DIG5",pattern:"XXXX5",payout:1.8}
];
function parseCsv(raw:string):Draw[]{
 const lines=raw.trim().split(/\r?\n/),headers=lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,""));
 const drawCol=headers.findIndex(h=>["CONCURSO","SORTEO","NUMERO DE SORTEO"].includes(h.toUpperCase()));
 const pos=["R1","R2","R3","R4","R5"].map(k=>headers.findIndex(h=>h.toUpperCase()===k));
 if(drawCol<0||pos.some(i=>i<0))throw Error("Encabezados CSV no reconocidos");
 return lines.slice(1).map(line=>{const c=line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));return{drawId:Number(c[drawCol]),digits:pos.map(i=>Number(c[i]))};})
 .filter(d=>Number.isInteger(d.drawId)&&d.digits.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
}
function combinations(rankings:number[][]):Combo[]{
 const rank=rankings.map(list=>{const m=Array(10).fill(99);list.forEach((d,i)=>m[d]=i);return m;});
 const out:Combo[]=[];
 for(const a of rankings[0].slice(0,5))for(const b of rankings[1].slice(0,5))for(const c of rankings[2].slice(0,5))for(const d of rankings[3].slice(0,5))for(const e of rankings[4].slice(0,5)){
  const code=[a,b,c,d,e].join("");let borda=0;
  for(let p=0;p<5;p++)borda+=5-rank[p][Number(code[p])];
  const modeScores=MODES.map(m=>{let s=1;for(let i=0;i<5;i++){const c=m.pattern[i];if(c!=="X"){const resultPos=Number(c)-1,digit=Number(code[i]);s*=1/(1+rank[resultPos][digit]);}}return s;});
  const payoutScore=modeScores.reduce((s,v,i)=>s+v*MODES[i].payout,0);
  out.push({code,borda,payoutScore,modeScores,rankSum:rank.reduce((s,r,p)=>s+r[Number(code[p])],0)});
 }
 return out.sort((a,b)=>b.borda-a.borda||a.code.localeCompare(b.code));
}
function seededShuffle<T>(items:T[],seed:number):T[]{
 const a=[...items];let x=(seed>>>0)||1;
 const rand=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
 for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
}
function select(all:Combo[],k:number,strategy:string):Combo[]{
 if(strategy==="v5_borda")return all.slice(0,k);
 if(strategy==="v5_payout_rank")return [...all].sort((a,b)=>b.payoutScore-a.payoutScore||b.borda-a.borda||a.code.localeCompare(b.code)).slice(0,k);
 if(strategy==="random_seeded")return seededShuffle(all,all.length*7919+Number(all[0]?.code||0)).slice(0,k);
 if(strategy==="v5_borda_diversified"){
  const remaining=[...all],chosen:Combo[]=[];
  while(chosen.length<k&&remaining.length){let bi=0,bv=-Infinity;for(let i=0;i<remaining.length;i++){const c=remaining[i],overlap=chosen.length?Math.max(...chosen.map(x=>[...c.code].reduce((n,d,p)=>n+(x.code[p]===d?1:0),0))):0;const v=c.borda-3*overlap;if(v>bv||(v===bv&&c.code<remaining[bi].code)){bi=i;bv=v;}}chosen.push(remaining.splice(bi,1)[0]);}
  return chosen;
 }
 if(strategy==="v5_coverage_equal"){
  const maxByMode=MODES.map((_,m)=>Math.max(...all.map(c=>c.modeScores[m])));
  const normalized=all.map(c=>c.modeScores.map((v,m)=>v/maxByMode[m]));
  const best=Array(MODES.length).fill(0),remaining=all.map((c,i)=>({c,i})),chosen:Combo[]=[];
  while(chosen.length<k&&remaining.length){let bi=0,bv=-Infinity;for(let i=0;i<remaining.length;i++){const v=normalized[remaining[i].i].reduce((s,x,m)=>s+Math.max(0,x-best[m]),0);if(v>bv||(v===bv&&remaining[i].c.code<remaining[bi].c.code)){bi=i;bv=v;}}const picked=remaining.splice(bi,1)[0];chosen.push(picked.c);normalized[picked.i].forEach((v,m)=>best[m]=Math.max(best[m],v));}
  return chosen;
 }
 throw Error("Estrategia desconocida "+strategy);
}
function matches(ticket:string,target:string,pattern:string){return [...pattern].every((c,i)=>c==="X"||ticket[i]===target[Number(c)-1]);}
type DrawMetric={drawId:number;gross:number;winningTickets:number;modeHits:Record<string,number>;uniqueModes:number};
function evaluate(rows:Row[],targets:Draw[],strategy:string,k:number){
 let gross=0,winningTickets=0,rawGross=0,cappedTickets=0;const modeTicketHits:Record<string,number>=Object.fromEntries(MODES.map(m=>[m.id,0])),modeDrawHits:Record<string,number>=Object.fromEntries(MODES.map(m=>[m.id,0]));
 const blocks=Array.from({length:10},(_,i)=>({block:i+1,draws:0,gross:0,winningTickets:0}));
 const perDraw:DrawMetric[]=[];
 rows.forEach((row,t)=>{const target=targets[t].digits.join(""),all=combinations(row.rankings),tickets=select(all,k,strategy);let dg=0,dw=0;const md:Record<string,number>={};for(const m of MODES)md[m.id]=0;
  for(const ticket of tickets){let prize=0;for(const m of MODES)if(matches(ticket.code,target,m.pattern)){prize+=m.payout;modeTicketHits[m.id]++;md[m.id]++;}if(prize>0){rawGross+=prize;if(prize>CAP)cappedTickets++;prize=Math.min(prize,CAP);dg+=prize;dw++;}}
  for(const m of MODES)if(md[m.id]>0)modeDrawHits[m.id]++;
  gross+=dg;winningTickets+=dw;const block=blocks[Math.floor(t/30)];block.draws++;block.gross+=dg;block.winningTickets+=dw;perDraw.push({drawId:row.drawId,gross:dg,winningTickets:dw,modeHits:md,uniqueModes:Object.values(md).filter(x=>x>0).length});
 });
 const cost=k*TICKET_COST*rows.length,net=gross-cost,positiveBlocks=blocks.filter(b=>b.gross>k*TICKET_COST*b.draws).length;
 const bestDraw=[...perDraw].sort((a,b)=>b.gross-a.gross)[0];
 const grossWithoutBest=gross-(bestDraw?.gross||0),costWithoutBest=cost-k*TICKET_COST;
 const byMode=MODES.map(m=>({mode:m.id,winningTickets:modeTicketHits[m.id],drawsWithHit:modeDrawHits[m.id],grossAttribution:modeTicketHits[m.id]*m.payout}));
 const splits=[{period:"exploracion_1_150",from:0,to:150},{period:"confirmacion_151_300",from:150,to:300}].map(s=>{const subset=perDraw.slice(s.from,s.to),g=subset.reduce((a,b)=>a+b.gross,0),c=k*TICKET_COST*subset.length;return{period:s.period,draws:subset.length,gross:g,cost:c,net:g-c,roi:(g-c)/c,winningTickets:subset.reduce((a,b)=>a+b.winningTickets,0)};});
 return{strategy,ticketsPerDraw:k,ticketCost:TICKET_COST,costPerDraw:k*TICKET_COST,totalCost:cost,winningTickets,grossPrize:gross,rawGrossPrize:rawGross,cappedTickets,netProfit:net,roi:net/cost,drawsWithAnyWinningTicket:perDraw.filter(x=>x.winningTickets>0).length,drawsWithAll23Coverage:perDraw.filter(x=>x.uniqueModes===23).length,meanDistinctModesHitPerDraw:perDraw.reduce((s,x)=>s+x.uniqueModes,0)/perDraw.length,positive30DrawBlocks:positiveBlocks,blocks:blocks.map(b=>({...b,cost:k*TICKET_COST*b.draws,net:b.gross-k*TICKET_COST*b.draws,roi:(b.gross-k*TICKET_COST*b.draws)/(k*TICKET_COST*b.draws)})),bestDraw,grossWithoutBestDraw:grossWithoutBest,roiWithoutBestDraw:costWithoutBest>0?(grossWithoutBest-costWithoutBest)/costWithoutBest:null,splits,byMode};
}
async function main(){
 const res=await fetch(SOURCE,{cache:"no-store"});if(!res.ok)throw Error("CSV HTTP "+res.status);const csv=await res.text(),sha=createHash("sha256").update(csv).digest("hex");
 if(sha!==EXPECTED_SHA)throw Error("El CSV cambió respecto al conjunto congelado. SHA actual="+sha+"; esperado="+EXPECTED_SHA+". No se recalculó con otra ventana.");
 const draws=parseCsv(csv);const targets=draws.filter(d=>d.drawId>=FIRST&&d.drawId<=LAST);
 if(targets.length!==TEST||targets[0]?.drawId!==FIRST||targets.at(-1)?.drawId!==LAST)throw Error("El tramo congelado #36743–#37042 no está íntegro.");
 for(let i=1;i<targets.length;i++)if(targets[i].drawId!==targets[i-1].drawId+1)throw Error("Sorteos no consecutivos.");
 const needed=TRAIN+TEST,input=draws.filter(d=>d.drawId<=FIRST-1).slice(-(needed+WARMUP));
 const report=buildV4Report(input,3,3,needed,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
 if(!Array.isArray(report?.backtest)||report.backtest.length!==needed)throw Error("V5 no devolvió los 1,300 rankings esperados.");
 const rows=(report.backtest as Row[]).slice(TRAIN);
 const strategies=["v5_borda","v5_payout_rank","v5_borda_diversified","v5_coverage_equal","random_seeded"];
 const comparisons=strategies.map(strategy=>({strategy,results:BUDGETS.map(k=>evaluate(rows,targets,strategy,k))}));
 const output={study:"Maxi Kombo · cobertura de modalidades PICKS · V5 congelada",sourceSha256:sha,firstDrawId:FIRST,lastDrawId:LAST,evaluatedDraws:TEST,developmentDraws:150,confirmationDraws:150,initialHistory:TRAIN,warmup:WARMUP,rankingSource:"Los rankings de V5 se reconstruyen walk-forward con el historial previo; no se usan resultados del sorteo objetivo.",candidateSpace:"Producto cartesiano Top 5 de cada posición = 3,125 boletos candidatos por sorteo.",ticketCost:TICKET_COST,payoutScale:3,maxPayoutPerTicket:CAP,modeCount:MODES.length,modeRules:"Las 23 modalidades regulares de PICKS; las inversas son el orden inverso literal. Se excluye Bola de Oro y no se aplica de nuevo el 83%. Cada boleto cuesta $3 una sola vez.",strategies:{v5_borda:"Orden Borda de los cinco rankings posicionales.",v5_payout_rank:"Ordena por suma de pagos regulares multiplicados por un proxy de rango: producto de 1/(1+posición) para las posiciones exigidas.",v5_borda_diversified:"Borda con penalización por coincidencias posicionales frente a boletos ya elegidos.",v5_coverage_equal:"Selección voraz que maximiza la mejora marginal de cobertura normalizada y con el mismo peso para cada una de las 23 modalidades.",random_seeded:"Muestra pseudoaleatoria reproducible del mismo espacio de 3,125 combinaciones."},methodNote:"Los proxies de rango son puntuaciones heurísticas, no probabilidades calibradas. La selección se realiza antes de comparar con el resultado real.",comparisons:comparisons};
 await writeFile("tris-maxikombo-coverage-comparison.json",JSON.stringify(output,null,2)+"\n");
 const lines=["# Maxi Kombo · comparación de cobertura V5 congelada","","Tramo #"+FIRST+"–#"+LAST+"; 300 sorteos; 23 modalidades regulares; costo $3 por boleto; mismo universo de 3,125 candidatos." ,"","| Estrategia | Boletos/sorteo | Costo | Bruto | Neto | ROI | Sorteos con premio | Bloques positivos / 10 |","|---|---:|---:|---:|---:|---:|---:|---:|"];
 for(const g of comparisons)for(const x of g.results)lines.push("| "+g.strategy+" | "+x.ticketsPerDraw+" | $"+x.totalCost.toFixed(2)+" | $"+x.grossPrize.toFixed(2)+" | $"+x.netProfit.toFixed(2)+" | "+(100*x.roi).toFixed(2)+"% | "+x.drawsWithAnyWinningTicket+" | "+x.positive30DrawBlocks+"/10 |");
 lines.push("","## Confirmación (últimos 150 sorteos)","","| Estrategia | Boletos/sorteo | Bruto | Neto | ROI |","|---|---:|---:|---:|---:|");
 for(const g of comparisons)for(const x of g.results){const s=x.splits[1];lines.push("| "+g.strategy+" | "+x.ticketsPerDraw+" | $"+s.gross.toFixed(2)+" | $"+s.net.toFixed(2)+" | "+(100*s.roi).toFixed(2)+"% |");}
 if(process.env.GITHUB_STEP_SUMMARY)await (await import("node:fs/promises")).appendFile(process.env.GITHUB_STEP_SUMMARY,lines.join("\n")+"\n");
 console.log(JSON.stringify(output,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
