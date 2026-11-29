/** Exact legacy Final/Anti/Pool2–Pool7 engine extracted for shared UI and batch-ledger use. */
export interface LegacyPoolDraw { win:number[] }
export interface LegacyPoolResult { final:number[];anti:number[];p2:number[];p3:number[];p4:number[];p5:number[];p6:number[];p7:number[] }
export function calculateLegacyPools(draws:LegacyPoolDraw[],poolSize=6):LegacyPoolResult {
 if(!draws||draws.length<2)return {final:[],anti:[],p2:[],p3:[],p4:[],p5:[],p6:[],p7:[]};
 const lastDraw=draws[draws.length-1].win,prevDraw=draws[draws.length-2].win,window50=draws.slice(-50).map(d=>d.win);
 const scores:{num:number;score:number;freq:number;gap:number;coOccur:number}[]=[];
 for(let i=0;i<=9;i++){
  let freq=0;window50.forEach(d=>{if(d.includes(i))freq++;});
  let gap=0;for(let j=draws.length-1;j>=Math.max(0,draws.length-50);j--){if(draws[j].win.includes(i)){gap=draws.length-1-j;break;}}
  let coOccur=0;draws.slice(-20).forEach(d=>{if(d.win.includes(i)&&lastDraw.some(ld=>d.win.includes(ld)))coOccur++;});
  let score=freq*2.5+coOccur*3.5+(gap>0&&gap<=15?gap*.8:0);
  if(lastDraw.includes(i)||prevDraw.includes(i))score-=20;
  scores.push({num:i,score,freq,gap,coOccur});
 }
 scores.sort((a,b)=>a.score-b.score);const anti=scores.slice(0,2).map(s=>s.num);scores.sort((a,b)=>b.score-a.score);
 const p2=[...scores].sort((a,b)=>b.score-a.score).slice(0,poolSize).map(s=>s.num);
 const p3=[...scores].sort((a,b)=>b.gap-a.gap).slice(0,poolSize).map(s=>s.num);
 const p4=[...scores].sort((a,b)=>b.coOccur-a.coOccur).slice(0,poolSize).map(s=>s.num);
 const p5=[...scores].sort((a,b)=>(b.freq*1.5+(10-b.gap))-(a.freq*1.5+(10-a.gap))).slice(0,poolSize).map(s=>s.num);
 const p6=[...scores].sort((a,b)=>(b.coOccur*2+b.freq)-(a.coOccur*2+a.freq)).slice(0,poolSize).map(s=>s.num);
 const all=[p2,p3,p4,p5,p6],candidateFinal=Array.from(new Set([...p4,...p2,...p3,...p5,...p6]));
 candidateFinal.sort((a,b)=>{
  const fa=all.filter(p=>p.includes(a)).length,fb=all.filter(p=>p.includes(b)).length;
  if(fb!==fa)return fb-fa;
  return (scores.find(s=>s.num===b)?.score||0)-(scores.find(s=>s.num===a)?.score||0);
 });
 const final=candidateFinal.slice(0,poolSize),chunk=Math.max(1,Math.floor(poolSize/3));
 const middle=[final.slice(chunk,chunk*2),p2.slice(chunk,chunk*2),p3.slice(chunk,chunk*2),p4.slice(chunk,chunk*2),p5.slice(chunk,chunk*2),p6.slice(chunk,chunk*2)];
 const middleFreq:Record<number,number>={};middle.forEach(row=>row.forEach(n=>{middleFreq[n]=(middleFreq[n]||0)+1;}));
 const candidate7=Object.keys(middleFreq).map(Number);
 candidate7.sort((a,b)=>{
  const fa=middleFreq[a],fb=middleFreq[b];if(fb!==fa)return fb-fa;
  return (scores.find(s=>s.num===b)?.score||0)-(scores.find(s=>s.num===a)?.score||0);
 });
 scores.forEach(s=>{if(candidate7.length<poolSize&&!candidate7.includes(s.num))candidate7.push(s.num);});
 const p7=candidate7.slice(0,poolSize);
 return {final,anti,p2,p3,p4,p5,p6,p7};
}
