/**
 * Shared verified canonical TRIS dataset loader.
 * Both the research dashboard and Intuition dashboard use this exact source,
 * SHA-256 verification, CSV adapter, and INA quarantine contract.
 */
import type { Draw } from "../research-core";
import { importTrisCsv } from "./data-adapter";
import { buildInaCore, type InaCoreResult } from "./ina-core";
import { computeSha256Hex, snapshotFromCanonicalManifest, verifySnapshotBytes, type CanonicalSourceManifest } from "./ina-snapshot";

export const OFFICIAL_TRIS_CSV_URL = "https://raw.githubusercontent.com/pakinja/pakin/refs/heads/master/Tris.csv";
export const CANONICAL_TRIS_CSV_URL =
  "https://raw.githubusercontent.com/cedalonu/tris_analytics/research-core-v1/data/canonical/Tris.csv";
export const CANONICAL_TRIS_MANIFEST_URL =
  "https://raw.githubusercontent.com/cedalonu/tris_analytics/research-core-v1/data/canonical/source-manifest.json";

export interface CanonicalTrisDataset {
  draws: Draw[];
  manifest: CanonicalSourceManifest;
  ina: InaCoreResult;
  status: "verified";
  source: "remote" | "bundled-fallback";
}


/** Fail closed when manifest metadata disagrees with the parsed canonical rows. */
export function assertCanonicalManifestMatchesDraws(
  manifest: CanonicalSourceManifest,
  draws: Draw[],
  byteLength: number,
): void {
  if (manifest.schemaVersion !== 1 || !manifest.snapshot ||
      !/^([a-f0-9]{64})$/i.test(manifest.sha256) ||
      !Number.isInteger(manifest.byteLength) || manifest.byteLength < 1 ||
      !Number.isInteger(manifest.rowCount) || manifest.rowCount < 1 ||
      !Number.isInteger(manifest.earliestDrawId) || !Number.isInteger(manifest.latestDrawId) ||
      !manifest.fetchedAt || Number.isNaN(Date.parse(manifest.fetchedAt))) {
    throw new Error("El manifiesto canónico no cumple el esquema esperado.");
  }
  if (byteLength !== manifest.byteLength) throw new Error("El tamaño del CSV no coincide con el manifiesto.");
  if (draws.length !== manifest.rowCount) throw new Error("El número de sorteos no coincide con el manifiesto.");
  if (draws[0]?.drawId !== manifest.earliestDrawId ||
      draws.at(-1)?.drawId !== manifest.latestDrawId) {
    throw new Error("El rango de concursos no coincide con el manifiesto canónico.");
  }
  if (manifest.earliestDate && draws[0]?.date !== manifest.earliestDate) {
    throw new Error("La fecha del primer concurso no coincide con el manifiesto canónico.");
  }
  if (manifest.latestDate && draws.at(-1)?.date !== manifest.latestDate) {
    throw new Error("La fecha del último concurso no coincide con el manifiesto canónico.");
  }
}

export async function loadCanonicalTrisDataset(fetcher: typeof fetch = fetch): Promise<CanonicalTrisDataset> {
  // Vite injects BASE_URL in browser builds; Node-based audits use the root fallback.
  // Prioridad 1: igual que Main, consultar directamente el CSV oficial de Pakin.
  // El manifiesto se calcula sobre los bytes recibidos, de modo que INA conserva
  // la verificación SHA-256 sin depender de que el workflow programado haya corrido.
  try {
    const liveUrl = `${OFFICIAL_TRIS_CSV_URL}?_tris_refresh=${Date.now()}`;
    const response = await fetcher(liveUrl, { cache: "no-store" });
    if (!response.ok) throw new Error(`Fuente oficial HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const fetchedAt = new Date().toISOString();
    const imported = importTrisCsv(new TextDecoder().decode(bytes), fetchedAt);
    const gaps = imported.validation.warnings.filter(warning => warning.startsWith("draw gap "));
    if (imported.validation.errors.length || gaps.length) {
      throw new Error("El CSV oficial no superó la validación: " + [...imported.validation.errors, ...gaps].slice(0, 4).join("; "));
    }
    const draws = imported.validation.valid;
    if (!draws.length) throw new Error("El CSV oficial no contiene sorteos válidos.");
    const sha256 = await computeSha256Hex(bytes);
    const dates = draws.map(draw => draw.date).filter((date): date is string => Boolean(date)).sort();
    const latest = draws.at(-1)!;
    const manifest: CanonicalSourceManifest = {
      schemaVersion: 1,
      sourceUrl: OFFICIAL_TRIS_CSV_URL,
      fetchedAt,
      sha256,
      byteLength: bytes.byteLength,
      rowCount: draws.length,
      earliestDrawId: draws[0].drawId,
      latestDrawId: latest.drawId,
      earliestDate: dates[0] ?? null,
      latestDate: latest.date ?? dates.at(-1) ?? null,
      snapshot: `Tris-${latest.drawId}-${sha256.slice(0, 12)}.csv`,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
    };
    assertCanonicalManifestMatchesDraws(manifest, draws, bytes.byteLength);
    const snapshot = snapshotFromCanonicalManifest(manifest);
    if (!(await verifySnapshotBytes(bytes, snapshot))) throw new Error("No se pudo verificar la huella SHA-256 de la fuente oficial.");
    const ina = buildInaCore({ snapshot, validation: imported.validation });
    if (ina.status !== "ready") throw new Error("INA puso la fuente oficial en cuarentena: " + ina.blockers.join("; "));
    return { draws, manifest, ina, status: "verified", source: "remote" };
  } catch (officialError) {
    // Si Pakin no responde, continuar con el snapshot canónico publicado y validado.
    console.warn("[TRIS] Fuente oficial en vivo no disponible; usando snapshot verificado.", officialError);
  }

  const baseUrl = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  const bundledCsvUrl = `${baseUrl}data/canonical/Tris.csv`;
  const bundledManifestUrl = `${baseUrl}data/canonical/source-manifest.json`;
  let source: CanonicalTrisDataset["source"] = "remote";
  let csvResponse: Response;
  let manifestResponse: Response;
  try {
    [csvResponse, manifestResponse] = await Promise.all([
      fetcher(CANONICAL_TRIS_CSV_URL, { cache: "no-store" }),
      fetcher(CANONICAL_TRIS_MANIFEST_URL, { cache: "no-store" }),
    ]);
    if (!csvResponse.ok || !manifestResponse.ok) {
      throw new Error(`Remote source HTTP ${csvResponse.status}/${manifestResponse.status}`);
    }
  } catch (remoteError) {
    source = "bundled-fallback";
    try {
      [csvResponse, manifestResponse] = await Promise.all([
        fetcher(bundledCsvUrl, { cache: "no-store" }),
        fetcher(bundledManifestUrl, { cache: "no-store" }),
      ]);
      if (!csvResponse.ok || !manifestResponse.ok) {
        throw new Error(`Bundled fallback HTTP ${csvResponse.status}/${manifestResponse.status}`);
      }
    } catch (fallbackError) {
      const remoteMessage = remoteError instanceof Error ? remoteError.message : String(remoteError);
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      throw new Error(`No se pudo cargar fuente remota ni respaldo local. Remoto: ${remoteMessage}. Respaldo: ${fallbackMessage}`);
    }
  }

  const bytes = new Uint8Array(await csvResponse.arrayBuffer());
  const manifest = await manifestResponse.json() as CanonicalSourceManifest;
  if (manifest.schemaVersion !== 1 || !manifest.snapshot || !/^[a-f0-9]{64}$/i.test(manifest.sha256) ||
      !Number.isInteger(manifest.rowCount) || manifest.rowCount < 1 ||
      !Number.isInteger(manifest.byteLength) || manifest.byteLength < 1 ||
      !manifest.fetchedAt || Number.isNaN(Date.parse(manifest.fetchedAt))) {
    throw new Error("El manifiesto canónico no cumple el esquema esperado.");
  }
  if (bytes.byteLength !== manifest.byteLength) throw new Error("El tamaño del CSV no coincide con el manifiesto.");
  const snapshot = snapshotFromCanonicalManifest(manifest);
  if (!(await verifySnapshotBytes(bytes, snapshot))) throw new Error("La huella SHA-256 del CSV no coincide con el manifiesto canónico.");

  const imported = importTrisCsv(new TextDecoder().decode(bytes), manifest.fetchedAt);
  const gaps = imported.validation.warnings.filter(warning => warning.startsWith("draw gap "));
  if (imported.validation.errors.length || gaps.length) {
    throw new Error("El histórico canónico no superó la validación: " + [...imported.validation.errors, ...gaps].slice(0, 4).join("; "));
  }
  assertCanonicalManifestMatchesDraws(manifest, imported.validation.valid, bytes.byteLength);
  const ina = buildInaCore({ snapshot, validation: imported.validation });
  if (ina.status !== "ready") throw new Error("INA puso el histórico en cuarentena: " + ina.blockers.join("; "));
  return { draws: imported.validation.valid, manifest, ina, status: "verified", source };
}
