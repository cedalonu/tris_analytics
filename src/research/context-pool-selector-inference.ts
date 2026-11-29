/** Paired, draw-cluster inference for selector-vs-baseline inclusion-rate differences.
 * Bootstrap resamples entire draws (five positions stay clustered); sign permutation is
 * a null-control on paired draw-level differences. Fixed seed makes report reproducible.
 */
export interface PairedDrawDifference { drawId:number; difference:number; }
export interface PairedInference { pairedDraws:number; meanDifference:number; bootstrap95:[number,number]; signPermutationP:number; repetitions:number; seed:number; }
function seededRandom(seed:number):()=>number {let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function mean(a:number[]):number{return a.reduce((s,x)=>s+x,0)/Math.max(1,a.length);}
function quantile(sorted:number[],p:number):number{const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);}
export function pairedDrawInference(rows:PairedDrawDifference[],repetitions=5000,seed=20261129):PairedInference {
 if(!rows.length||rows.some(r=>!Number.isInteger(r.drawId)||!Number.isFinite(r.difference)||r.difference < -1||r.difference>1)||new Set(rows.map(r=>r.drawId)).size!==rows.length)throw new Error("paired draw differences must be unique, finite, and bounded [-1,1]");
 if(!Number.isInteger(repetitions)||repetitions<1000)throw new Error("inference repetitions must be integer >=1000");
 const vals=rows.map(r=>r.difference),obs=mean(vals),rng=seededRandom(seed),boot:number[]=[],perm:number[]=[];let extreme=0;
 for(let k=0;k<repetitions;k++){
  let b=0,p=0;for(let i=0;i<vals.length;i++){b+=vals[Math.floor(rng()*vals.length)];p+=vals[i]*(rng()<.5?-1:1);}
  boot.push(b/vals.length);p/=vals.length;perm.push(p);if(Math.abs(p)>=Math.abs(obs))extreme++;
 }
 boot.sort((a,b)=>a-b);
 return{pairedDraws:rows.length,meanDifference:obs,bootstrap95:[quantile(boot,.025),quantile(boot,.975)],signPermutationP:(extreme+1)/(repetitions+1),repetitions,seed};
}
