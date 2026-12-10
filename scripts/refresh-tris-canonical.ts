#!/usr/bin/env tsx
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
const SOURCE_URL = "https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const fetchedAt = new Date().toISOString();
const sourceUrl = `${SOURCE_URL}?_tris_refresh=${Date.now()}`;
const response = await fetch(sourceUrl, { cache: "no-store" });
if (!response.ok) throw new Error("Official TRIS CSV fetch failed: HTTP " + response.status);
const bytes = new Uint8Array(await response.arrayBuffer());
const csv = new TextDecoder().decode(bytes);
const imported = importTrisCsv(csv, fetchedAt);
if (imported.validation.errors.length) throw new Error("Official CSV validation failed: " + imported.validation.errors.slice(0,10).join("; "));
const gaps = imported.validation.warnings.filter(w => w.startsWith("draw gap "));
if (gaps.length) throw new Error("Official CSV has contest gaps: " + gaps.slice(0,10).join("; "));
const draws = imported.validation.valid;
if (!draws.length) throw new Error("Official CSV contains no valid draws.");
let previous: typeof draws = [];
try {
 const old = importTrisCsv(await readFile("data/canonical/Tris.csv","utf8"));
 if (old.validation.errors.length || old.validation.warnings.some(w=>w.startsWith("draw gap "))) throw new Error("Existing canonical snapshot is invalid.");
 previous = old.validation.valid;
} catch(error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
const byId = new Map(draws.map(d=>[d.drawId,d]));
for (const old of previous) {
 const now=byId.get(old.drawId);
 if (!now || now.digits.join("")!==old.digits.join("") || now.date!==old.date) throw new Error("Official CSV changed or removed canonical prefix at #" + old.drawId);
}
const latest=draws.at(-1)!;
const sha256=createHash("sha256").update(bytes).digest("hex");
let previousManifest: any = null;
try {
 previousManifest = JSON.parse(await readFile("data/canonical/source-manifest.json","utf8"));
} catch(error) {
 if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
if (previousManifest?.sha256 === sha256 &&
    previousManifest?.latestDrawId === latest.drawId &&
    previousManifest?.rowCount === draws.length) {
 const existingBytes = await readFile("data/canonical/Tris.csv");
 if (Buffer.compare(existingBytes, Buffer.from(bytes)) === 0) {
  console.log(JSON.stringify({
   status:"unchanged",
   latestDrawId:latest.drawId,
   latestDigits:latest.digits.join(""),
   latestDate:latest.date,
   rowCount:draws.length,
   sha256,
   message:"Official CSV and canonical snapshot are identical; no files changed and no deployment is needed."
  },null,2));
  process.exit(0);
 }
}
const manifest={
 schemaVersion:1,sourceUrl:SOURCE_URL,fetchedAt,sha256,byteLength:bytes.byteLength,rowCount:draws.length,
 earliestDrawId:draws[0].drawId,latestDrawId:latest.drawId,earliestDate:draws[0].date,latestDate:latest.date,
 snapshot:"Tris-"+latest.drawId+"-"+sha256.slice(0,12)+".csv",
 etag:response.headers.get("etag"),lastModified:response.headers.get("last-modified")
};
await mkdir("data/canonical",{recursive:true}); await mkdir("public/data/canonical",{recursive:true});
await writeFile("data/canonical/Tris.csv",bytes); await writeFile("public/data/canonical/Tris.csv",bytes);
const manifestText=JSON.stringify(manifest,null,2)+"\n";
await writeFile("data/canonical/source-manifest.json",manifestText); await writeFile("public/data/canonical/source-manifest.json",manifestText);
console.log(JSON.stringify({status:latest.drawId>(previous.at(-1)?.drawId??0)?"updated":"unchanged",previousLatestDrawId:previous.at(-1)?.drawId??null,latestDrawId:latest.drawId,latestDigits:latest.digits.join(""),latestDate:latest.date,rowCount:draws.length,sha256,fetchedAt},null,2));
