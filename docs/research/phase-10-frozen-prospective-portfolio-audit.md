# Fase 10 — Cartera prospectiva congelada

**Branch:** `research-core-v1`  
**Estado al corte:** ledger/continuidad verificados; panel con lectura dinámica de snapshot publicado; CI y deploy aprobados para commit `40f3d98f` (run `46222781672`). Pages artifact `15295060142` inspeccionado y reporta el resultado de 37012 (15 forecasts resueltos; 2 hits vs 5 baseline; siguiente objetivo 37013 con 17/20 forecasts). Se detectó que la copia `public/data/canonical` estaba atrasada en 37009 aunque `data/canonical` ya estaba en 37012; se corrigió el workflow live y quedó verificado: Pages artifact `15294737040` contiene CSV y manifest al corte 37012. CI/deploy run `46223024114` éxito. Browser visual externo no verificable con las herramientas disponibles. Panel ampliado con tabla de forecasts congelados (candidato/config/pool/baseline) y resultados resueltos por familia/candidato; barras comparativas de hit rate forecast vs baseline. TypeScript, build y audit INA wiring aprobados para commit `b7e6d0fb`; research validation y real-history integration continúan en curso.

## Auditoría del motor
- `src/research/prospective-portfolio-monitor.ts`: manifiesto de cartera congelada con IDs y configuraciones, validación de configuración, resumen por bloques y métricas descriptivas.
- `src/research/intuition-prospective.ts`: forecast prospectivo con hash de historia previa y resolución posterior al resultado.
- `scripts/run-tris-prospective-portfolio.ts`: runner local que crea/reutiliza manifiesto y ledgers JSONL (forecasts/results), resuelve forecasts pendientes contra CSV actualizado y emite reporte.
- Tests `src/research/prospective-portfolio-monitor.test.ts` cubren congelamiento de configuración, pendientes, falta de forecasts, cobertura y rechazo de duplicados/mismatches.

## Integración de interfaz
- `src/FrozenProspectivePortfolio.tsx`: panel con protocolo, runner, checklist y carga automática de `./data/phase10/latest-report.md`.
- Workflow de Pages copia el último artifact exitoso a `research-preview-source/public/data/phase10` antes del build; publica el snapshot junto con manifiesto, forecasts, results y concordancia.
- Dashboard enruta fase 10 y catálogo enlaza el panel.
- **Limitación:** es un snapshot publicado por despliegue, no live/polling. El artifact original conserva 90 días de retención. La inspección visual externa de navegador sigue sin confirmarse.

## Checklist
- [x] Auditoría motor/runner/tests.
- [x] Panel informativo con límites declarados.
- [x] Dashboard/catalog montaje de fase 10.
- [x] TypeScript check, tests, build y validación de investigación aprobados en commit `32f605b5`.
- [x] Despliegue de preview completado (workflow exitoso).
- [x] Ciclo prospectivo CI completado exitosamente.
- [x] Validación de investigación e integración de histórico real CI: runs 46219823520 y 46219823600, éxito; core checks run 46219823558, éxito.
- [ ] Inspección visual en navegador (despliegue exitoso, pero la página no pudo inspeccionarse externamente con las herramientas disponibles).
- [x] Workflow automatizado creado para bootstrap/continuidad de manifiesto y ledger en artifact (90 días de retención; portfolioId `tris-portfolio-e47924e1`; target 37012; 15/20 forecasts congelados; 5 omitidos; 0 resultados).
- [x] Primer artifact verificado: run `46219682929`, artifact `15293645003`; manifiesto `tris-portfolio-e47924e1` (20 miembros), target 37012.
- [x] Hash de snapshot CSV en reporte y fingerprint de historia previa en forecasts.
- [x] Auditar los 5 candidatos que no produjeron forecast sobre CSV al corte 37011: 3 ausencia-retorno no encontraron dígito con ausencia exactamente igual al umbral (R5/20, R2/1, R3/8); 2 transición full5 tuvieron soporte contextual 1/5 (lag 3, contexto 13969) y 2/5 (lag 1, contexto 03790). No se retro-generan forecasts.
- [x] Verificar continuidad del mismo manifiesto/ledger en workflow exitoso run 46219870301 (commit 918bab1c); artifact recuperado y restaurado con rutas aplanadas.
- [x] Verificar forecast freeze antes del resultado en snapshot target 37012: 15 forecasts, 5 omisiones, 0 resolved al corte 37011; no backfill.
- [x] Conexión de publicación de ledger snapshot al dashboard (CI/deploy run 46223024114; Pages artifact contiene reporte, manifiesto, forecasts, results y concordancia).
- [x] Panel de forecasts/resoluciones por candidato/familia con barras comparativas; build/deploy run `46223200269` éxito; Pages artifact `15293674988` inspeccionado, incluye UI y JSONL; TypeScript/build/audit wiring aprobados. Validaciones de investigación e integración histórica todavía en curso.
- [x] Resolver prospectivamente el concurso 37012: 15/20 oportunidades congeladas, 15 forecasts resueltos, 75% cobertura; 2 hits (13.33%) contra 5 baseline (33.33%), delta -20 pp. Un solo concurso, evidencia descriptiva insuficiente.
- [x] Forecast siguiente objetivo 37013: 17/20 miembros con forecast; 3 omitidos.
- [x] Validar sincronización `public/data/canonical` vs `data/canonical`: live cycle run `46223024121` exitoso; commit bot `81b142ca`; Pages artifact `15294737040` contiene CSV/manifiesto 37012.
- [x] Primera resolución prospectiva (37012) y cobertura/baseline pareado descriptivos; continuar acumulación, no inferencia.
- [ ] Acumular bloques prospectivos con volumen suficiente; no inferir ventaja del resultado de un solo concurso.
- [ ] Evidencia prospectiva suficiente; sin afirmaciones de edge ni EV.

## Automatización
- Workflow `.github/workflows/tris-frozen-prospective-portfolio.yml`: disparador por push a `research-core-v1` y manual dispatch (no schedule, porque GitHub schedule ejecuta en la rama default; no se toca `main`); recupera último artifact exitoso, ejecuta runner sobre `data/canonical/Tris.csv`, publica reporte y ledger como artifact con retención 90 días.
- La continuidad queda condicionada a artifacts de Actions; no es ledger web ni almacenamiento indefinido. Bootstrap, artifact y continuidad están verificados; retención 90 días.

## Operación
Runner: `npm run research:prospective-portfolio -- ./data/Tris.csv ./data/prospective-portfolio`. El ledger debe conservarse entre corridas; no borrar ni regenerar el manifiesto para continuar.

## Auditoría de omisiones (snapshot CSV, último sorteo 37011)

| Candidato | Diagnóstico verificable |
|---|---|
| ausencia-retorno R5, umbral 20 | Ausencias por dígito 0–9: 0,12,4,7,11,2,6,31,8,3; ninguno exactamente 20. Pool vacío. |
| transición full5 lag 3 | Contexto actual 13969; 1 coincidencia histórica, mínimo 5 requerido. |
| ausencia-retorno R2, umbral 1 | Ausencias: 11,9,4,0,13,21,5,15,8,6; ningún dígito exactamente 1. |
| transición full5 lag 1 | Contexto actual 03790; 2 coincidencias, mínimo 5 requerido. |
| ausencia-retorno R3, umbral 8 | Ausencias: 9,14,19,0,7,44,2,1,6,3; ningún dígito exactamente 8. |

Los diagnósticos se basan en la historia canónica al sorteo 37011 y explican por qué el generador devolvió null. Si cambia el corte histórico, se deben recalcular; no se modifica el manifiesto ni se retro-generan pronósticos.

## Resultado prospectivo inicial

| Métrica, sorteo 37012 | Resultado |
|---|---:|
| Miembros congelados | 20 |
| Forecasts generados | 15 |
| Forecasts resueltos | 15 |
| Cobertura | 75% |
| Hits de forecasts | 2/15 (13.33%) |
| Hits baseline pareado | 5/15 (33.33%) |
| Diferencia | -20 pp |
| Próximo target | 37013 |
| Forecasts próximos | 17/20 |

Resultado de un solo concurso, parcial por omisiones; no prueba ventaja ni calibración. Se conserva la cartera sin ajustes.

## Estado del panel actualizado
- Panel mantiene snapshot inicial, enlaces a bootstrap/continuidad/deploy y diagnóstico gráfico de 5 omisiones.
- Se añadió sección que carga el reporte Markdown del ledger publicado, con estados de carga, error y éxito.
- Workflow deploy copia snapshot desde el artifact CI; Pages artifact `15294566379` inspeccionado y contiene `research-preview/data/phase10/latest-report.md`, manifiesto, forecasts JSONL y concordancia. Reporte confirma último sorteo 37011, target 37012, 15/20 forecasts, 5 omitidos y 0 resueltos.
- Build y despliegue aprobados para commit `40f3d98f` (run `46222781672`). El panel recibe snapshot publicado; no es live.
- Hallazgo adicional: en el artifact desplegado el `public/data/canonical/source-manifest.json` todavía mostraba corte 37009, mientras el reporte del ledger ya estaba en 37012. Se añadió sincronización de `public/data/canonical/Tris.csv` y manifest al workflow `tris-live-prospective.yml` (commit `cc971a51`); live cycle `46223024121` y deploy `46223024114` exitosos. Pages artifact `15294737040` verifica el CSV/manifest en 37012 y report phase10 actualizado.
- Inspección visual del navegador continúa pendiente; no se declara verificación visual.
