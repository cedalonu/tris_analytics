import type { Digit } from "../research-core";

export interface R5GaltonInputs {
  transition: Digit[];
  complementary: Digit[];
  history: Digit[];
  recentWindow?: number;
  previousWindow?: number;
  layers?: number;
}
export interface R5GaltonTrace {
  base: Digit[];
  final: Digit[];
  forceByDigit: number[];
  layers: Digit[][];
  moves: number;
  recentWindow: number;
  previousWindow: number;
  layerCount: number;
}
const DIGITS: Digit[]=[0,1,2,3,4,5,6,7,8,9];
const rankMap=(ranking:Digit[])=>Array.from({length:10},(_,d)=>ranking.indexOf(d as Digit)<0?9:ranking.indexOf(d as Digit));
function rate(history:Digit[],digit:Digit){return history.length?history.filter(x=>x===digit).length/history.length:0;}
/** Deterministic Galton-inspired ranking cascade. No RNG: each peg's direction comes
 * from rank disagreement (Transition vs Complementary) and recent positional momentum.
 * Adjacent swaps preserve a permutation and each digit can move at most one lane/layer.
 */
export function buildR5GaltonRanking(input:R5GaltonInputs):R5GaltonTrace{
 const recentWindow=Math.max(1,Math.floor(input.recentWindow??12));
 const previousWindow=Math.max(1,Math.floor(input.previousWindow??12));
 const layerCount=Math.max(1,Math.floor(input.layers??9));
 const transition=input.transition.length===10?input.transition:DIGITS;
 const complementary=input.complementary.length===10?input.complementary:DIGITS;
 const tRank=rankMap(transition),cRank=rankMap(complementary);
 const recent=input.history.slice(-recentWindow),previous=input.history.slice(-(recentWindow+previousWindow),-recentWindow);
 const forceByDigit=DIGITS.map(d=>{
   const disagreement=(cRank[d]-tRank[d])/9;
   const momentum=rate(recent,d)-rate(previous,d);
   return 0.68*disagreement+0.32*momentum;
 });
 const base=[...transition].sort((a,b)=>(tRank[a]+cRank[a])- (tRank[b]+cRank[b])||a-b);
 let order=[...base],moves=0;const trace:Digit[][]=[ [...order] ];
 const thresholds=Array.from({length:layerCount},(_,i)=>0.34*Math.max(0,1-i/Math.max(1,layerCount-1)));
 for(let layer=0;layer<layerCount;layer++){
  const moved=new Set<Digit>(),leftToRight=layer%2===0;
  const indices=leftToRight?Array.from({length:9},(_,i)=>i):Array.from({length:9},(_,i)=>8-i);
  for(const i of indices){
   const left=order[i],right=order[i+1];
   if(moved.has(left)||moved.has(right))continue;
   const fL=forceByDigit[left],fR=forceByDigit[right],threshold=thresholds[layer];
   let swap=false;
   if(leftToRight)swap=fR>threshold&&fR>fL;
   else swap=fL>threshold&&fL>fR;
   if(swap){order[i]=right;order[i+1]=left;moved.add(left);moved.add(right);moves++;}
  }
  trace.push([...order]);
 }
 return {base,final:order,forceByDigit,layers:trace,moves,recentWindow,previousWindow,layerCount};
}
