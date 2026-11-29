# Fase 8 — Benchmarks de presupuesto equivalente

**Fecha:** 2026-11-28  
**Rama:** research-core-v1  
**Estado:** benchmark engine/tests preexistentes auditados; panel dedicado y worker añadidos; CI y ejecución empírica pendientes.

## Auditoría previa
- `src/research/candidate-portfolio-benchmarks.ts`: construye tres benchmarks con igual tamaño `size`: frecuencia-only, transition-only, recent-pool. La selección dentro de cada subconjunto es aleatoria y reproducible por seed; no representa un algoritmo optimizado.
- `src/research/candidate-portfolio-benchmarks.test.ts`: comprueba tamaño común, composición de familia/método, determinismo y error cuando el presupuesto excede una familia elegible.
- Walk-forward compartido: `candidate-portfolio-walk-forward.ts`, estrictamente pre-target; reporta Discovery, Validation, Holdout, tasa, baseline pareado, delta, coverage, skipped y estabilidad por bloques.
- El runner de fase 7 ya incluía los tres benchmarks; la fase 8 se separa para visualización y evaluación dedicada.

## Panel añadido
- `src/EqualBudgetBenchmarks.tsx`
- `src/research/equal-budget-benchmarks.worker.ts`
- Montaje en `ResearchDashboard.tsx`, fase 8 habilitada en catálogo.
- Presupuestos 10 y 20, combinables; 1–10 carteras aleatorias de catálogo por presupuesto; block size 5–100.
- Fuente: CSV canónico branch research-core-v1; no synthetic fallback; valida errores y draw gaps; mínimo 201 draws.
- Tabla y barras comparativas holdout, cobertura, señal draws, delta, fases y estabilidad. SHA-256 se muestra para el CSV cargado.
- Cálculo en Worker para mantener UI responsiva.

## Interpretación / límites
1. Igualar número de candidatos controla tamaño de cartera, pero no corrige composición, dependencia, selección múltiple ni optimismo de selección.
2. Los benchmarks frequency-only, transition-only y recent-pool son selecciones aleatorias reproducibles dentro de familias/métodos elegibles, no comparadores ajustados ni optimizados.
3. El random-catalog se replica; no debe agregarse como si sus réplicas fueran draws independientes.
4. Tasa de señal estructural y delta no equivalen a acierto de boleto, profit, ROI ni EV.
5. Holdout histórico es retrospectivo; prospective frozen ledger sigue siendo requisito antes de inferencia confirmatoria.

## Corrección de rendimiento (tras congelamiento en Firefox)\n- Primera versión: ejecutaba ambos presupuestos 10 y 20 con 5 réplicas aleatorias por presupuesto; podía producir 16 evaluaciones de cartera y cada evaluación recalculaba walk-forward sobre toda la historia. Costo excesivo para navegador.\n- Corrección: presupuesto único por corrida (default 10), 1 réplica aleatoria por defecto (máximo 3), ventana de 400 sorteos recientes con 200 warm-up y cálculo Worker. Emite mensajes de progreso por benchmark. El reporte declara ventana y total histórico.\n- La ventana limitada es una prueba de rendimiento y comparación local; no sustituye análisis histórico completo ni prospective.\n\n## Checklist
- [x] Auditar implementación y tests benchmark.
- [x] Panel dedicado, controles de presupuestos/repeticiones/bloques.
- [x] Worker de cálculo separado.
- [x] Montaje dashboard/catálogo fase 8.
- [x] SHA-256 fuente en UI.
- [ ] CI TypeScript/build/tests del commit final.
- [ ] Inspección visual preview.
- [ ] Ejecutar ambos budgets con CSV canónico y guardar reporte reproducible.
- [ ] Auditoría de coverage/skipped, denominadores, seeds, holdout boundaries y comparabilidad.
- [ ] Paridad CLI/panel con el mismo snapshot/hashes.
- [ ] No declarar superioridad predictiva ni efecto económico sin prospectiva.
