/** Descriptive overlap audit for the opposing long/short absence methods. */
export interface AbsencePairSummary { count:number; meanIntersection:number; meanUnion:number; disjointRate:number; identicalRate:number; meanJaccard:number; }
export function summarizeAbsencePair(p2:number[],p3:number[]):AbsencePairSummary {
 if(!p2.length||!p3.length||p2.some(x=>!Number.isInteger(x)||x<0||x>9)||p3.some(x=>!Number.isInteger(x)||x<0||x>9)||new Set(p2).size!==p2.length||new Set(p3).size!==p3.length)throw new Error("invalid candidate sets");
 const a=new Set(p2),b=new Set(p3),intersection=[...a].filter(x=>b.has(x)).length,union=new Set([...a,...b]).size;
 return {count:1,meanIntersection:intersection,meanUnion:union,disjointRate:intersection===0?1:0,identicalRate:intersection===union?1:0,meanJaccard:union?intersection/union:1};
}
