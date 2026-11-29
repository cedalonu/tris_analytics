import {importTrisCsv} from "./data-adapter";
import {generateIntuitionCandidates} from "./intuition-candidate-generator";
import {selectCandidatePortfolio} from "./candidate-portfolio-selector";
import {buildPortfolioPhaseBoundaries,evaluateCandidatePortfolioWalkForward} from "./candidate-portfolio-walk-forward";
self.onmessage=(e:MessageEvent<{csv:string;budget:number;blockSize:number}>)=>{
 try{const parsed=importTrisCsv(e.data.csv);if(parsed.validation.errors.length)throw new Error("CSV inválido: "+parsed.validation.errors.slice(0,4).join(" · "));
 const gaps=parsed.validation.warnings.filter(w=>w.startsWith("draw gap "));if(gaps.length)throw new Error("Discontinuidades: "+gaps.slice(0,3).join(" · "));
 const all=parsed.validation.valid;if(all.length<201)throw new Error("Se requieren al menos 201 sorteos válidos");
 const draws=all.slice(-400),catalog=generateIntuitionCandidates(),boundaries=buildPortfolioPhaseBoundaries(draws),reports=[],cache=new Map();
 const methods=["family-balanced","max-diversity","redundancy-control"] as const;
 for(let i=0;i<methods.length;i++){self.postMessage({progress:"Evaluando cartera "+methods[i]+" ("+(i+1)+"/"+methods.length+")"});const portfolio=selectCandidatePortfolio(methods[i],e.data.budget,20261128+i,catalog);reports.push(evaluateCandidatePortfolioWalkForward(draws,portfolio,catalog,boundaries,methods[i],e.data.blockSize,cache));}
 self.postMessage({ok:true,drawCount:draws.length,totalDraws:all.length,range:[draws[0].drawId,draws.at(-1)!.drawId],candidateCount:catalog.length,boundaries,reports});
 }catch(err){self.postMessage({ok:false,error:err instanceof Error?err.message:"Stability error"});}
};
