import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { buildV4Report } from "../src/HybridV4Panel";

const file=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(file,"utf8"), parsed=importTrisCsv(raw);
if(parsed.validation.errors.length) throw Error(parsed.validation.errors.slice(0,20).join("\n"));
if(parsed.validation.warnings.some(x=>x.startsWith("draw gap "))) throw Error("CSV has draw gaps; evaluation stopped.");
const draws=parsed.validation.valid, report=buildV4Report(draws as any,3,5,300) as any;
if(!report) throw Error("V4 report unavailable");
const rows=report.backtest as any[], byId=new Map(draws.map((d:any,i:number)=>[d.drawId,i]));
const smooth=(h:number,n:number)=>(h+1)/(n+10);
function score(idx:number,pos:number,digit:number,kind:"same"|"cross"|"blend"){
 const start=Math.max(1,idx-150), prev=draws[idx-1].digits;
 const sources=kind==="same"?[pos]:kind==="cross"?[pos-1,pos+1].filter(x=>x>=0&&x<5):[pos,...[pos-1,pos+1].filter(x=>x>=0&&x<5)];
 const vals:number[]=[];
 for(const src of sources){
  let n=0,h=0;
  for(let j=start;j<idx;j++){
   if(draws[j-1].digits[src]===prev[src]){n++;if(draws[j].digits[pos]===digit)h++;}
  }
  vals.push(smooth(h,n));
 }
 return vals.length?vals.reduce((a,b)=>a+Math.log(b),0)/vals.length:Math.log(.1);
}
const modes=["V4","SAME","CROSS","BLEND"] as const;
function evaluate(mode:typeof modes[number],start:number,end:number){
 let integral=0;const posHits=[0,0,0,0,0],dist=Array(6).fill(0);
 for(let k=start;k<end;k++){
  const row=rows[k],idx=byId.get(row.drawId);if(idx===undefined)throw Error("Missing draw "+row.drawId);
  let hits=0;
  for(let p=0;p<5;p++){
   const base=row.rankings[p] as number[];
   const list=mode==="V4"?base.slice(0,5):base.map((digit:number,rank:number)=>({digit,rank,s:score(idx,p,digit,mode.toLowerCase() as any)})).sort((a,b)=>b.s-a.s||a.rank-b.rank).slice(0,5).map(x=>x.digit);
   if(list.includes(row.actual[p])){hits++;posHits[p]++;}
  }
  dist[hits]++;if(hits===5)integral++;
 }
 const n=end-start;return {n,integralHits:integral,integralPct:100*integral/n,byPosition:posHits.map((hits,p)=>({position:"R"+(p+1),hits,pct:100*hits/n})),distribution:dist};
}
const n=rows.length,a=Math.floor(n*.5),b=Math.floor(n*.75);
const segs=[{id:"Discovery",start:0,end:a},{id:"Validation",start:a,end:b},{id:"Holdout",start:b,end:n}];
const results=segs.map(s=>({segment:s.id,firstDraw:rows[s.start]?.drawId,lastDraw:rows[s.end-1]?.drawId,baseline:evaluate("V4",s.start,s.end),samePosition:evaluate("SAME",s.start,s.end),crossPosition:evaluate("CROSS",s.start,s.end),blend:evaluate("BLEND",s.start,s.end)}));
const output={experiment:"V4 conditional positional transitions",source:file,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,candidatesPerPosition:5,rankingDepth:10,window:150,models:{samePosition:"Rerank V4 top ten by smoothed P(current Rk digit | previous draw Rk digit equals the target's previous Rk digit)",crossPosition:"Rerank by mean smoothed conditional rate using previous-draw adjacent positions (Rk-1 and Rk+1) as context",blend:"Mean log score across same-position and available adjacent-position contexts"},split:segs.map(s=>({id:s.id,n:s.end-s.start,firstDraw:rows[s.start]?.drawId,lastDraw:rows[s.end-1]?.drawId})),results,safeguards:["V4 engines and ten-digit rankings remain frozen; only ordering within the ten candidates changes.","Exactly five candidates per position for every method.","All transition estimates use only draws strictly earlier than the target draw, with a rolling 150-draw window and Laplace smoothing.","Chronological 50/25/25 split; no tuning on Validation or Holdout.","Exploratory screen; no significance or predictive guarantee is claimed."]};
const dir="reports/v4-positional-transition-screen";await mkdir(dir,{recursive:true});await writeFile(dir+"/latest.json",JSON.stringify(output,null,2)+"\n");
const md=["# V4 · criba de transiciones posicionales","","- Histórico válido: "+draws.length,"- Ventana evaluada: "+n+" (#"+output.firstDraw+"–#"+output.lastDraw+")","- SHA-256: "+output.sha256,"- Ventana móvil: 150 sorteos anteriores; cinco candidatos por posición.","","| Segmento | Método | Integral | R1 | R2 | R3 | R4 | R5 |","|---|---|---:|---:|---:|---:|---:|---:|",...results.flatMap(s=>[["V4",s.baseline],["Misma posición",s.samePosition],["Posiciones vecinas",s.crossPosition],["Combinado",s.blend]].map(([name,r]:any)=>"| "+s.segment+" | "+name+" | "+r.integralHits+"/"+r.n+" ("+r.integralPct.toFixed(2)+"%) | "+r.byPosition.map((x:any)=>x.hits+"/"+r.n+" ("+x.pct.toFixed(1)+"%)").join(" | ")+" |")),"","## Salvaguardas",...output.safeguards.map(x=>"- "+x)].join("\n");
await writeFile(dir+"/latest.md",md+"\n");console.log(JSON.stringify(output,null,2));
