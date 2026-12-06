import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createServer } from 'vite';
import { parseTrisCSV } from '../src/tris-csv';

const sourcePath = resolve('data/canonical/Tris.csv');
const outputPath = resolve('public/data/comparativa/latest.json');
const csv = await readFile(sourcePath, 'utf8');
const allDraws = parseTrisCSV(csv);

// Vite SSR transforma los imports CSS/TSX de App.tsx como parte de su pipeline.
const vite = await createServer({
  configFile: resolve('vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const app = await vite.ssrLoadModule('/src/App.tsx');
  const draws = app.getComparativaDraws(allDraws);
  const rows = await app.getComparativaRows(draws, allDraws);

  if (!rows.length || rows.some((row: any) => !Array.isArray(row.hits) || row.hits.length !== draws.length)) {
    throw new Error('La matriz Comparativa generada está incompleta; se cancela la publicación.');
  }

  const snapshot = {
    schemaVersion: 1,
    latestDraw: allDraws[allDraws.length - 1].num,
    historyKey: app.getComparativaHistoryKey(allDraws),
    draws,
    generatedAt: new Date().toISOString(),
    rows,
  };
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(snapshot), 'utf8');
  console.log(`Comparativa congelada: corte #${snapshot.latestDraw}, ${rows.length} filas, ${draws.length} columnas.`);
} finally {
  await vite.close();
}
