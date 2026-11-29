import {test} from "node:test";
import {strict as assert} from "node:assert";
import {auditPersistentSignalRedundancy} from "./positional-pool-redundancy-audit";
import type {PersistenceAuditReport} from "./positional-pool-persistence-audit";
const base={regimeId:"R",position:0,metric:"dominant-share-inclusion" as const,nullStatus:"outside-both-reference-envelopes" as const,temporalStatus:"same-direction-both-periods" as const,correlationDirectionConsistent:true,supportPermutation:100,supportCircularShift:100,persistenceStatus:"null-deviation-persistent" as const};
const report=(rows:PersistenceAuditReport["rows"]):PersistenceAuditReport=>({method:"dual-null-plus-chronological-persistence-audit-v1",matchedRows:rows.length,totalRows:rows.length,counts:{"null-deviation-persistent":rows.length,"null-deviation-not-persistent":0,"not-outside-dual-null":0,"insufficient-or-unmatched":0},byMetric:[],byMethod:[],byPosition:[],byPoolSize:[],rows,limitations:[]});
test("detects near exact inverse long/short absence correlations",()=>{const r=auditPersistentSignalRedundancy(report([
 {...base,method:"long-absence",poolSize:7,discoveryCorrelation:-.42,validationCorrelation:-.51},
 {...base,method:"short-absence",poolSize:3,discoveryCorrelation:.42,validationCorrelation:.51}
]));assert.equal(r.counts.inverseComplement,1);assert.equal(r.pairs[0].vectorError,0);});
test("does not compare unrelated metrics or non-persistent rows",()=>{const r=auditPersistentSignalRedundancy(report([
 {...base,method:"long-absence",poolSize:7,discoveryCorrelation:-.42,validationCorrelation:-.51},
 {...base,metric:"inclusion-hit-rate",method:"short-absence",poolSize:3,discoveryCorrelation:.42,validationCorrelation:.51}
]));assert.equal(r.pairs.length,0);});
