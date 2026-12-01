import test from "node:test";
import assert from "node:assert/strict";
import { buildR3MotorProposal } from "./r3-motor-generator";
import type { Digit } from "../research-core";

const history=Array.from({length:180},(_,i)=>((i*i+3*i+7)%10) as Digit);

test("R3 motor proposal is deterministic and returns five distinct digits",()=>{
  const first=buildR3MotorProposal(history,2,3);
  const second=buildR3MotorProposal(history,2,3);
  assert.deepEqual(first,second);
  assert.equal(first.digits.length,5);
  assert.equal(new Set(first.digits).size,5);
  assert.ok(first.digits.every(d=>Number.isInteger(d)&&d>=0&&d<=9));
});

test("R3 motor generator exposes four valid base-10 increments and full rankings",()=>{
  const result=buildR3MotorProposal(history,2,3);
  assert.deepEqual(Object.keys(result.motorIncrements).sort(),["M0","M1","M2","M3"]);
  for(const name of ["M0","M1","M2","M3"] as const){
    assert.ok(result.motorIncrements[name]>=0&&result.motorIncrements[name]<=9);
    assert.equal(result.motorRankings[name].length,10);
    assert.equal(new Set(result.motorRankings[name]).size,10);
  }
});

test("R3 preserves the V3 consensus-plus-equilibrium reference as a separate baseline",()=>{
  const result=buildR3MotorProposal(history,2,3);
  assert.equal(result.baselineDigits.length,5);
  assert.equal(new Set(result.baselineDigits).size,5);
  assert.equal(result.motorWeight+result.strategyWeight,1);
  assert.equal(result.motorWeight,0.7);
  assert.equal(result.strategyWeight,0.3);
});

test("R3 blend weights are normalized and configurable without changing candidate count",()=>{
  const motorOnly=buildR3MotorProposal(history,2,3,{motorWeight:1,strategyWeight:0});
  const strategyOnly=buildR3MotorProposal(history,2,3,{motorWeight:0,strategyWeight:1});
  assert.equal(motorOnly.motorWeight,1);
  assert.equal(motorOnly.strategyWeight,0);
  assert.equal(strategyOnly.motorWeight,0);
  assert.equal(strategyOnly.strategyWeight,1);
  assert.equal(motorOnly.digits.length,5);
  assert.equal(strategyOnly.digits.length,5);
  assert.equal(new Set(motorOnly.digits).size,5);
  assert.equal(new Set(strategyOnly.digits).size,5);
});

test("R3 rejects invalid blend weights",()=>{
  assert.throws(()=>buildR3MotorProposal(history,2,3,{motorWeight:-1,strategyWeight:1}));
  assert.throws(()=>buildR3MotorProposal(history,2,3,{motorWeight:0,strategyWeight:0}));
});

test("R3 motor ablation supports a single motor and rolling windows deterministically",()=>{
  const single=buildR3MotorProposal(history,2,3,{motorWeight:1,strategyWeight:0,motors:["M2"],motorWindow:20});
  const again=buildR3MotorProposal(history,2,3,{motorWeight:1,strategyWeight:0,motors:["M2"],motorWindow:20});
  assert.deepEqual(single,again);
  assert.equal(single.digits.length,5);
  assert.equal(new Set(single.digits).size,5);
});

test("R3 rejects invalid motor subsets and windows",()=>{
  assert.throws(()=>buildR3MotorProposal(history,2,3,{motors:[]}));
  assert.throws(()=>buildR3MotorProposal(history,2,3,{motors:["M1","M1"]}));
  assert.throws(()=>buildR3MotorProposal(history,2,3,{motorWindow:-1}));
});
