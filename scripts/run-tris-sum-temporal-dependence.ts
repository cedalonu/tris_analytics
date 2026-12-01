#!/usr/bin/env tsx
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,basename} from "node:path";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
const [input,firstArg,lastArg]=process.argv.slice(2);
if(!input||!firstArg||!lastArg)throw Error("Usage: <Tris.csv> <firstDraw> <lastDraw>");
const csv=await readFile(resolve(input),"utf8"),parsed=importTrisCsv(csv);
if(parsed.validation.errors.length)throw Error(parsed.validation.errors.slice(0,20).join("\n"));
const first=Number(firstArg),last=Number(lastArg),draws=parsed.validation.valid.filter(d=>d.drawId>=first&&d.drawId<=last).sort((a,b)=>a.drawId-b.drawId);
if(draws.length!==20000||draws[0].drawId!==first||draws.at(-1)!.drawId!==last)throw Error("Expected 20,000 contiguous draws");
const sums=draws.map(r=>r.digits.reduce((a,b)=>a+b,0));
const mean=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length;
const variance=(x:number[])=>{const m=mean(x);return x.reduce((s,v)=>s+(v-m)**2,0)/(x.length-1);};
const acf=(x:number[],maxLag:number)=>{const m=mean(x),den=x.reduce((s,v)=>s+(v-m)**2,0);return Array.from({length:maxLag},(_,i)=>{const lag=i+1;let num=0;for(let t=lag;t<x.length;t++)num+=(x[t]-m)*(x[t-lag]-m);return{lag,rho:num/den};});};
function nwMean(x:number[],lag:number){const n=x.length,m=mean(x),g0=x.reduce((s,v)=>s+(v-m)**2,0)/n;let lrv=g0;for(let k=1;k<=lag;k++){let g=0;for(let t=k;t<n;t++)g+=(x[t]-m)*(x[t-k]-m);g/=n;lrv+=2*(1-k/(lag+1))*g;}const se=Math.sqrt(Math.max(0,lrv)/n);return{mean:m,se,t:m/se,longRunVariance:lrv};}
const blockSize=100,blocks=Array.from({length:200},(_,i)=>({index:i+1,startDrawId:draws[i*blockSize].drawId,endDrawId:draws[(i+1)*blockSize-1].drawId,meanSum:mean(sums.slice(i*blockSize,(i+1)*blockSize))}));
const blockMeans=blocks.map(b=>b.meanSum),disc=blockMeans.slice(0,100),valid=blockMeans.slice(100);
const d=blockMeans.map((_,i)=>i<100?0:1),y=blockMeans;
const diff=mean(valid)-mean(disc);
const groupResidual=blockMeans.map((v,i)=>v-(i<100?mean(disc):mean(valid)));
const centeredGroup=blockMeans.map((_,i)=>(i<100?-.5:.5)*groupResidual[i]);
let contrastMeat=centeredGroup.reduce((s,v)=>s+v*v,0);
for(let k=1;k<=10;k++){let g=0;for(let t=k;t<200;t++)g+=centeredGroup[t]*centeredGroup[t-k];contrastMeat+=2*(1-k/11)*g;}
const contrastDenom=50;
const nw={mean:diff,se:Math.sqrt(Math.max(0,contrastMeat))/contrastDenom,t:diff/(Math.sqrt(Math.max(0,contrastMeat))/contrastDenom)};
const trendX=Array.from({length:200},(_,i)=>i-99.5),xbar=mean(trendX),ybar=mean(y),sxx=trendX.reduce((s,v)=>s+(v-xbar)**2,0),slope=trendX.reduce((s,v,i)=>s+(v-xbar)*(y[i]-ybar),0)/sxx;
const resid=y.map((v,i)=>v-(ybar+slope*(trendX[i]-xbar)));
const meat=Array(200).fill(0).map((_,i)=>resid[i]*trendX[i]);let lrv=meat.reduce((s,v)=>s+v*v,0);for(let k=1;k<=10;k++){let g=0;for(let t=k;t<200;t++)g+=meat[t]*meat[t-k];lrv+=2*(1-k/11)*g;}const slopeSe=Math.sqrt(lrv)/(sxx);
const rng=(()=>{let a=122026;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};})();
function mbbDiff(L:number,B=10000){const vals:number[]=[];for(let b=0;b<B;b++){const sample:number[]=[];while(sample.length<200){const start=Math.floor(rng()*200);for(let k=0;k<L&&sample.length<200;k++)sample.push(blockMeans[(start+k)%200]);}vals.push(mean(sample.slice(100))-mean(sample.slice(0,100)));}vals.sort((a,b)=>a-b);return{blockLength:L,repetitions:B,ci95:[vals[Math.floor(.025*B)],vals[Math.floor(.975*B)]],fractionBootstrapDiffNegative:vals.filter(v=>v<0).length/B};}
const firstMean=mean(sums.slice(0,10000)),secondMean=mean(sums.slice(10000)),overall=mean(sums),sd=Math.sqrt(variance(sums));
const report={method:"tris-sum-temporal-dependence-v1",generatedAt:new Date().toISOString(),source:basename(resolve(input)),sourceSha256:createHash("sha256").update(csv).digest("hex"),protocol:{firstDrawId:first,lastDrawId:last,drawCount:20000,blockSize,blockCount:200,discoveryDraws:10000,validationDraws:10000,neweyWestLag:10,movingBlockBootstrapRepetitions:10000,bootstrapBlockLengths:[5,10,20],seed:122026},summary:{overallMean:overall,overallSd:sd,theoreticalIidMean:22.5,theoreticalIidSd:Math.sqrt(41.25),discoveryMean:firstMean,validationMean:secondMean,difference:secondMean-firstMean},drawLevelAutocorrelation:acf(sums,50),blockMeanAutocorrelation:acf(blockMeans,20),neweyWestDifference:{difference:diff,se:nw.se,t:nw.t,lag:10,interpretation:"HAC standard error on 200 ordered 100-draw block means; indicator step contrast"},linearTrend:{slopePer100DrawBlock:slope,se:slopeSe,t:slope/slopeSe,lag:10},movingBlockBootstrap:[5,10,20].map(L=>mbbDiff(L)),blocks};
const out=resolve("reports/sum-temporal-dependence");await mkdir(out,{recursive:true});await writeFile(resolve(out,"latest.json"),JSON.stringify(report,null,2)+"\n");
const lines=["# Fase 123 — Dependencia temporal y persistencia de la suma","","Sorteos: "+first+"–"+last,"Bloques: 200 bloques consecutivos de 100 sorteos","HAC Newey-West: rezago 10","Bootstrap circular por bloques: 10,000 repeticiones; longitudes 5, 10 y 20 bloques","","## Resumen","| Métrica | Valor |","|---|---:|","| Media total | "+overall.toFixed(5)+" |","| Desviación estándar | "+sd.toFixed(5)+" |","| Media teórica iid | 22.50000 |","| SD teórica iid | "+Math.sqrt(41.25).toFixed(5)+" |","| Media descubrimiento | "+firstMean.toFixed(5)+" |","| Media validación | "+secondMean.toFixed(5)+" |","| Diferencia | "+diff.toFixed(5)+" |","","## Dependencia temporal","| Contraste | Diferencia/pendiente | SE HAC | t HAC |","|---|---:|---:|---:|","| Media validación - descubrimiento | "+diff.toFixed(5)+" | "+nw.se.toFixed(5)+" | "+nw.t.toFixed(4)+" |","| Tendencia por bloque de 100 | "+slope.toFixed(6)+" | "+slopeSe.toFixed(6)+" | "+(slope/slopeSe).toFixed(4)+" |","","## Bootstrap circular","| Longitud | IC 95% diferencia | Fracción de réplicas con diferencia negativa |","|---:|---|---:|",...report.movingBlockBootstrap.map(b=>"| "+b.blockLength+" | ["+b.ci95[0].toFixed(5)+", "+b.ci95[1].toFixed(5)+"] | "+b.fractionBootstrapDiffNegative.toFixed(5)+" |"),"","","## ACF suma por sorteo","| Rezago | ACF |","|---:|---:|",...report.drawLevelAutocorrelation.map(a=>"| "+a.lag+" | "+a.rho.toFixed(5)+" |"),"","","## ACF medias por bloque de 100","| Rezago | ACF |","|---:|---:|",...report.blockMeanAutocorrelation.map(a=>"| "+a.lag+" | "+a.rho.toFixed(5)+" |"),"","## Advertencias","- HAC y bootstrap son análisis de robustez; con solo 200 bloques las aproximaciones siguen teniendo incertidumbre.","- La división temporal fue fijada previamente; no se modifica ningún predictor.","- Una deriva histórica no implica capacidad de anticipar el próximo sorteo.","- El bootstrap circular conserva tramos locales, pero presupone estacionariedad aproximada bajo el nulo."];await writeFile(resolve(out,"latest.md"),lines.join("\n")+"\n");console.log(out);
