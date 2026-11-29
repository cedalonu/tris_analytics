# Fase 10 — Cartera prospectiva congelada

**Branch:** `research-core-v1`  
**Estado:** motor/runner preexistentes auditados; panel informativo montado; conexión web al ledger persistente pendiente; validación CI pendiente.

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
- [ ] CI/build/tests en commit final.
- [ ] Inspección visual en navegador.
- [ ] Inicializar manifiesto/ledger local persistente y verificar hash.
- [ ] Verificar continuidad del mismo manifiesto entre ejecuciones.
- [ ] Verificar forecast freeze antes del resultado; no backfill.
- [ ] Validar resolución, cobertura, pending/unforecasted y paired baseline con registros reales.
- [ ] Evidencia prospectiva suficiente; sin afirmaciones de edge ni EV.

## Operación
Runner: `npm run research:prospective-portfolio -- ./data/Tris.csv ./data/prospective-portfolio`. El ledger debe conservarse entre corridas; no borrar ni regenerar el manifiesto para continuar.
