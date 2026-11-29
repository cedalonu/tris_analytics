import {importTrisCsv} from "./data-adapter";
import {generateIntuitionCandidates} from "./intuition-candidate-generator";
import {selectCandidatePortfolio} from "./candidate-portfolio-selector";
import {buildBenchmarkPortfolios} from "./candidate-portfolio-benchmarks";
import {buildPortfolioPhaseBoundaries,evaluateCandidatePortfolioWalkForward} from "./candidate-portfolio-walk-forward";
self.onmessage=(event:MessageEvent<{csv:string;sizes:number[];randomReplications:number;blockSize:number}>)=>{
 try{
  const parsed=importTrisCsv(event.data.csv);
  if(parsed.validation.errors.length)throw new Error("CSV inválido: "+parsed.validation.errors.slice(0,4).join(" · "));
  const warnings=parsed.validation.warnings.filter(w=>w.startsWith("draw gap "));
  if(warnings.length)throw new Error("Se detuvo por discontinuidades: "+warnings.slice(0,3).join(" · "));
  const draws=parsed.validation.valid;if(draws.length<201)throw new Error("Se requieren ≥201 concursos; hay "+draws.length);
  const catalog=generateIntuitionCandidates(),boundaries=buildPortfolioPhaseBoundaries(draws),reports=[];
  for(const size of event.data.sizes){
   for(const b of buildBenchmarkPortfolios(catalog,size,20261125))reports.push(evaluateCandidatePortfolioWalkForward(draws,b.portfolio,catalog,boundaries,b.name,event.data.blockSize));
   for(const method of ["family-balanced","max-diversity","redundancy-control","random"] as const){
    const reps=method==="random"?event.data.randomReplications:1;
    for(let k=0;k<reps;k++){const seed=20261125+k,portfolio=selectCandidatePortfolio(method,size,seed,catalog);reports.push(evaluateCandidatePortfolioWalkForward(draws,portfolio,catalog,boundaries,portfolio.method+(method==="random"?" #"+(k+1):""),event.data.blockSize));}
   }
  }
  self.postMessage({ok:true,drawCount:draws.length,range:[draws[0].drawId,draws.at(-1)!.drawId],candidateCount:catalog.length,boundaries,reports});
 }catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Error de walk-forward"});}
};
