# Fase 10 — Cartera prospectiva congelada

**Branch:** `research-core-v1`  
**Estado al corte:** motor/runner; continuidad de artifact CI; validación, build y despliegue aprobados para commit `918bab1c`. Panel revisado y actualizado en commit `647f5df3`; su build/deploy de este nuevo commit está pendiente de confirmación. Conexión web al ledger persistente pendiente; inspección visual de navegador no verificada.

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
- [x] Validación de investigación e integración de histórico real CI: runs 46219823520 y 46219823600, éxito; core checks run 46219823558, éxito.
- [ ] Inspección visual en navegador (la página no pudo inspeccionarse externamente; despliegue workflow run 46219870590 exitoso para commit 918bab1c).
- [x] Workflow automatizado creado para bootstrap/continuidad de manifiesto y ledger en artifact (90 días de retención; bootstrap inicial verificado: portfolioId `tris-portfolio-e47924e1`; target 37012; 15/20 forecasts congelados; 5 candidatos omitidos; 0 resultados).
- [x] Primer artifact verificado: run `46219682929`, artifact `15293645003`; manifiesto `tris-portfolio-e47924e1` (20 miembros), target 37012.
- [x] Hash de snapshot CSV en reporte y fingerprint de historia previa en forecasts.
- [x] Auditar los 5 candidatos que no produjeron forecast sobre CSV al corte 37011: 3 ausencia-retorno no encontraron dígito con ausencia exactamente igual al umbral (R5/20, R2/1, R3/8); 2 transición full5 tuvieron soporte contextual 1/5 (lag 3, contexto 13969) y 2/5 (lag 1, contexto 03790). No se retro-generan forecasts.
- [x] Verificar continuidad del mismo manifiesto/ledger en workflow exitoso run 46219870301 (commit 918bab1c); artifact recuperado y restaurado con rutas aplanadas.
- [ ] Verificar forecast freeze antes del resultado; no backfill.
- [ ] Validar resolución, cobertura, pending/unforecasted y paired baseline con registros reales.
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

## Estado del panel actualizado
- El panel mantiene snapshot inicial claramente etiquetado, incluye enlaces a bootstrap/continuidad/deploy y tabla/gráfica de barras de ausencias por dígito para explicar las cinco omisiones.
- La visual es diagnóstica de corte 37011 y no se presenta como feed en vivo.
- Commit panel: `647f5df38cbd82751c1d026af21a5b7eec0e80b5`; checks y deploy del commit todavía por verificar.
