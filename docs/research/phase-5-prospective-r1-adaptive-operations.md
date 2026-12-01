# Operación del ledger prospectivo R1 Adaptativa

## Alcance
Este proceso pertenece exclusivamente a `research-phase5-prospective-r1-adaptive-v1`. No despliega ni modifica la aplicación de producción.

## Ejecución
1. Actualizar `data/canonical/Tris.csv` únicamente con una captura oficial validada y su manifiesto correspondiente.
2. En GitHub, abrir Actions → **TRIS prospective R1 Adaptativa ledger**.
3. Seleccionar **Run workflow**, mantener la rama `research-phase5-prospective-r1-adaptive-v1` y ejecutar con `data/canonical/Tris.csv`.
4. Revisar el job, el artefacto `prospective-r1-adaptive-ledger` y `data/prospective-r1-adaptive/latest.md`.

El primer ciclo congela el pronóstico del concurso siguiente al último concurso del CSV. En ciclos posteriores, resuelve los pronósticos pendientes que ya tengan resultado oficial y congela el siguiente concurso todavía no registrado.

## Importante: frecuencia de ejecución
El workflow incluye disparador por push a esta rama y ejecución manual. No se añadió un cron porque GitHub Actions programa los eventos `schedule` desde la rama predeterminada del repositorio, lo que podría ejecutar el proceso fuera de esta rama de investigación. Para automatizar cada actualización horaria sin trasladar investigación a la rama predeterminada, primero se necesita un mecanismo externo autorizado o una decisión explícita sobre esa arquitectura.

## Controles
- No sobrescribir ni editar líneas existentes de `forecasts.jsonl` o `results.jsonl`.
- Un concurso solo puede tener un pronóstico congelado y cada pronóstico una sola conciliación.
- La historia debe ser consecutiva y tener al menos 400 concursos.
- La predicción se calcula con R1, pool 3, presupuesto 1 y ventana de historia 400; el modo previo resuelve empates por el dígito menor.
- La captura de resultados no ejecuta pruebas de significancia intermedias.
- No considerar el acumulado descriptivo como evidencia confirmatoria antes de completar 2,000 concursos.
- Si cambia el motor, la configuración o la fuente de datos histórica de referencia, detener esta réplica y abrir un protocolo versionado nuevo.

## Archivos
- Runner: `scripts/run-tris-prospective-r1-adaptive.ts`
- Workflow: `.github/workflows/tris-prospective-r1-adaptive.yml`
- Ledger: `data/prospective-r1-adaptive/forecasts.jsonl`, `results.jsonl`
- Resumen: `latest.json`, `latest.md`
