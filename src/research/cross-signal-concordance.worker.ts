import {analyzeCrossSignalConcordance} from "./cross-signal-concordance";
import type {Draw} from "../research-core";
self.onmessage=(event:MessageEvent<{draws:Draw[]}>)=>{
 try{const result=analyzeCrossSignalConcordance(event.data.draws);self.postMessage({ok:true,result});}
 catch(error){self.postMessage({ok:false,error:error instanceof Error?error.message:"Worker analysis failed"});}
};
