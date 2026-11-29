# Fase 9 — Estabilidad temporal de carteras

**Fecha:** 2026-11-28  
**Branch:** `research-core-v1`  
**Estado:** motor de bloques preexistente auditado; panel y worker separados añadidos; CI y corrida real pendientes.

## Auditoría del motor
- `candidate-portfolio-walk-forward.ts` ya contiene `buildHoldoutStabilityBlocks` y `summarizeStability`; bloques cronológicos del holdout, parciales/subpotenciados explícitos.
- Métricas existentes: tasa min/max/rango/SD, delta pareado medio, bloques delta positivos/negativos/neutrales, rachas positivas/negativas, cobertura y omitidos.
- Los bloques no son observaciones independientes y holdout es histórico. La estabilidad no prueba capacidad predictiva ni retorno.

## Integración nueva
- `PortfolioTemporalStability.tsx`: vista dedicada, presupuesto 10/20 y bloque 10/15/25/40/50; muestra métricas por cartera, trayectoria por bloque, tasas/base/delta, señales, cobertura, omitidos y banderas parcial/subpotenciado.
- `portfolio-temporal-stability.worker.ts`: evalúa tres carteras outcome-blind: family-balanced, max-diversity, redundancy-control.
- CSV canónico `research-core-v1`; valida errores y gaps; calcula SHA-256. Para limitar carga usa últimos 400 sorteos (200 warm-up + 200 aprox. restantes para las fases), no todo el histórico.
- Panel integrado en ResearchDashboard y fase 9 habilitada en ResearchPhaseCatalog.
- Worker emite estado de avance, no bloquea el hilo de UI.

## Checklist
- [x] Auditoría del motor de estabilidad y su definición de holdout.
- [x] Panel dedicado con gráfica de trayectoria por bloques y tabla.
- [x] Worker para limitar carga UI.
- [x] Selección de presupuesto y tamaño de bloque.
- [x] Hash snapshot CSV mostrado.
- [x] Dashboard y catálogo montados.
- [ ] CI/build/tests de commit final.
- [ ] Inspección visual preview Firefox.
- [ ] Corrida canónica real; auditar soporte/denominadores/coverage/skipped y partial blocks.
- [ ] Verificar reproducibilidad seeds/hash y comparar sensibilidad a tamaños de bloque.
- [ ] No usar bloque como unidad independiente, no adaptar pools/memoria ni declarar edge sin prospectiva.
