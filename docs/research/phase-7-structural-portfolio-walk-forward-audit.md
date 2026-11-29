# Fase 7 — Walk-forward de carteras estructurales: auditoría de integración

**Rama:** `research-core-v1`  
**Auditoría:** 2026-11-28  
**Estado:** motor/selector/benchmarks/tests preexistentes; panel interactivo nuevo y montado; ejecución del reporte en navegador/CI pendiente de confirmación.

## Inventario auditado
- Motor: `src/research/candidate-portfolio-walk-forward.ts`
- Selector: `src/research/candidate-portfolio-selector.ts`
- Benchmarks: `src/research/candidate-portfolio-benchmarks.ts`
- Tests: `src/research/candidate-portfolio-walk-forward.test.ts`, selector y benchmarks.
- Runner offline: `scripts/run-tris-portfolio-walk-forward.ts`
- Worker: `src/research/candidate-portfolio-walk-forward.worker.ts`
- Panel: `src/StructuralPortfolioWalkForward.tsx`
- Montaje: `src/ResearchDashboard.tsx`
- Catálogo: `src/ResearchPhaseCatalog.tsx`

## Implementación de panel
- Carga CSV canónico, no usa fallback.
- Corre validación del adaptador y detiene ante gaps de draw ID.
- Requiere 201 concursos mínimo.
- Opciones presupuesto 10/20; réplicas aleatorias 1–10; bloque holdout ajustable 5–100.
- Worker para aislar el cálculo de UI.
- Ejecuta portafolios family-balanced, max-diversity, redundancy-control, random, y benchmarks frequency-only, transition-only y recent-pool.
- Presenta fases discovery/validation/holdout, tasa, baseline pareado, delta, cobertura, omitidos y bloques de estabilidad del holdout.
- Control de random con semillas deterministas.
- Cierra/termina el worker al cerrar el panel.

## Diseño y límites del motor
- 200 concursos iniciales como warm-up.
- Discovery/validation/holdout cronológicos, defaults 60%/20%/restante sobre la porción posterior al warm-up.
- Cada candidato se evalúa por walk-forward estricto; el target no participa en su señal.
- Baseline candidato pareado; agregación candidato×sorteo, por lo que los registros no son independientes.
- Holdout histórico no equivale a evidencia prospectiva.
- No calcula profit/EV ni predice boleto; no modifica memoria, pools, forecasts o ledger.
- La tasa agregada es una métrica de cobertura/ocurrencia de señales estructurales, no hit-rate de boleto ni retorno económico.

## Checklist
- [x] Inventario motor, selector, benchmarks, tests y CLI.
- [x] Panel interactivo nuevo.
- [x] Montaje en dashboard y fase 7 habilitada.
- [x] Worker separado para evitar congelar navegador.
- [ ] TypeScript/build CI del último commit.
- [ ] Inspección visual publicada.
- [ ] Ejecutar con histórico canónico y auditar output/phase boundaries.
- [ ] Confirmar paridad runner-panel con CSV/hashes comunes.
- [ ] Revisar cobertura, skipped, presupuesto, selección de candidatos y estabilidad.
- [ ] No cerrar como predictivo sin ledger prospectivo frozen.
