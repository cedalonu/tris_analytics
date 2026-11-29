# Fase 10 — Cartera prospectiva congelada

**Branch:** `research-core-v1`  
**Estado:** motor/runner preexistentes auditados; panel informativo montado; build/despliegue, validación de investigación y ciclo prospectivo CI aprobados; validación de histórico real aún en curso; ledger automatizado por GitHub Actions/artifacts (retención 90 días); conexión web al ledger persistente pendiente; inspección visual externa no verificada.

## Auditoría del motor
- `src/research/prospective-portfolio-monitor.ts`: manifiesto de cartera congelada con IDs y configuraciones, validación de configuración, resumen por bloques y métricas descriptivas.
- `src/research/intuition-prospective.ts`: forecast prospectivo con hash de historia previa y resolución posterior al resultado.
- `scripts/run-tris-prospective-portfolio.ts`: runner local que crea/reutiliza manifiesto y ledgers JSONL (forecasts/results), resuelve forecasts pendientes contra CSV actualizado y emite reporte.
- Tests `src/research/prospective-portfolio-monitor.test.ts` cubren congelamiento de configuración, pendientes, falta de forecasts, cobertura y rechazo de duplicados/mismatches.

## Integración de interfaz
- `src/FrozenProspectivePortfolio.tsx`: panel informativo con protocolo, runner y checklist. No presenta métricas simuladas ni inventa el estado del ledger.
- Dashboard enruta fase 10 y catálogo enlaza el panel.
- **Limitación explícita:** no hay conexión desde el navegador al ledger persistente; ejecución y persistencia permanecen local/runner. No marcar como ejecución prospectiva activa hasta que el usuario configure y conserve ese ledger.

## Checklist
- [x] Auditoría motor/runner/tests.
- [x] Panel informativo con límites declarados.
- [x] Dashboard/catalog montaje de fase 10.
- [x] TypeScript check, tests, build y validación de investigación aprobados en commit `32f605b5`.
- [x] Despliegue de preview completado (workflow exitoso).
- [x] Ciclo prospectivo CI completado exitosamente.
- [ ] Validación integral de histórico real (workflow sigue en ejecución).
- [ ] Inspección visual en navegador (no se pudo verificar la página externamente en esta sesión).
- [x] Workflow automatizado creado para bootstrap/continuidad de manifiesto y ledger en artifact (90 días de retención; bootstrap inicial verificado: portfolioId `tris-portfolio-e47924e1`; target 37012; 15/20 forecasts congelados; 5 candidatos omitidos; 0 resultados).
- [x] Primer artifact verificado: run `46219682929`, artifact `15293645003`; manifiesto `tris-portfolio-e47924e1` (20 miembros), target 37012.
- [x] Hash de snapshot CSV en reporte y fingerprint de historia previa en forecasts.
- [ ] Auditar los 5 candidatos que no produjeron forecast; no completar retrospectivamente.
- [ ] Verificar continuidad del mismo manifiesto entre ejecuciones.
- [ ] Verificar forecast freeze antes del resultado; no backfill.
- [ ] Validar resolución, cobertura, pending/unforecasted y paired baseline con registros reales.
- [ ] Evidencia prospectiva suficiente; sin afirmaciones de edge ni EV.

## Automatización
- Workflow `.github/workflows/tris-frozen-prospective-portfolio.yml`: disparador por push a `research-core-v1` y manual dispatch (no schedule, porque GitHub schedule ejecuta en la rama default; no se toca `main`); recupera último artifact exitoso, ejecuta runner sobre `data/canonical/Tris.csv`, publica reporte y ledger como artifact con retención 90 días.
- La continuidad queda condicionada a artifacts de Actions; no es ledger web ni almacenamiento indefinido. Primera ejecución/bootstrap aún sin verificar.

## Operación
Runner: `npm run research:prospective-portfolio -- ./data/Tris.csv ./data/prospective-portfolio`. El ledger debe conservarse entre corridas; no borrar ni regenerar el manifiesto para continuar.
