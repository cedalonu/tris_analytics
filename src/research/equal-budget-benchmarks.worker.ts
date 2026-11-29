import {importTrisCsv} from "./data-adapter";
import {generateIntuitionCandidates} from "./intuition-candidate-generator";
import {selectCandidatePortfolio} from "./candidate-portfolio-selector";
import {buildBenchmarkPortfolios} from "./candidate-portfolio-benchmarks";
import {buildPortfolioPhaseBoundaries,evaluateCandidatePortfolioWalkForward} from "./candidate-portfolio-walk-forward";
self.onmessage=(e:MessageEvent<{csv:string;size:number;randomReplications:number;blockSize:number}>)=>{
 try{const p=importTrisCsv(e.data.csv);if(p.validation.errors.length)throw new Error("CSV inválido: "+p.validation.errors.slice(0,4).join(" · "));
 const gaps=p.validation.warnings.filter(x=>x.startsWith("draw gap "));if(gaps.length)throw new Error("Discontinuidades: "+gaps.slice(0,4).join(" · "));
 const all=p.validation.valid;if(all.length<201)throw new Error("Mínimo 201 sorteos; recibidos "+all.length);
 // Cap workload: preserve 200 warm-up draws, then evaluate the latest 200 outcomes.
 const draws=all.slice(-400),cat=generateIntuitionCandidates(),bounds=buildPortfolioPhaseBoundaries(draws),reports=[];
 self.postMessage({progress:"Construyendo tres benchmarks de presupuesto "+e.data.size+"…"});
 const base=buildBenchmarkPortfolios(cat,e.data.size,20261125);
 for(const b of base){self.postMessage({progress:"Evaluando "+b.name+"…"});reports.push(evaluateCandidatePortfolioWalkForward(draws,b.portfolio,cat,bounds,b.name,e.data.blockSize));}
 for(let k=0;k<e.data.randomReplications;k++){self.postMessage({progress:"Evaluando control aleatorio "+(k+1)+" de "+e.data.randomReplications+"…"});const portfolio=selectCandidatePortfolio("random",e.data.size,20261125+k,cat);reports.push(evaluateCandidatePortfolioWalkForward(draws,portfolio,cat,bounds,"random-catalog #"+(k+1),e.data.blockSize));}
 self.postMessage({ok:true,drawCount:draws.length,fullDrawCount:all.length,windowDrawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],candidateCount:cat.length,boundaries:bounds,reports});
 }catch(err){self.postMessage({ok:false,error:err instanceof Error?err.message:"Benchmark failure"});}
};
