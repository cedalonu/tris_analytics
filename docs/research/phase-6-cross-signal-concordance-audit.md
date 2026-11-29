# Fase 6 — Concordancia y evaluación integral: auditoría de montaje

**Rama:** `research-core-v1`  
**Fecha de auditoría:** 2026-11-28  
**Estado:** motor localizado, pruebas y runner presentes; panel interactivo montado contra el CSV canónico. Evaluación confirmatoria/prospectiva pendiente.

## Inventario

- Motor: `src/research/cross-signal-concordance.ts`
- Pruebas: `src/research/cross-signal-concordance.test.ts`
- Runner offline: `scripts/run-tris-concordance.ts`
- Especificación: `src/research/cross-signal-concordance-v1.md`
- Panel: `src/CrossSignalConcordanceView.tsx`
- Montaje: `src/ResearchDashboard.tsx`
- Catálogo: `src/ResearchPhaseCatalog.tsx`

## Qué calcula el motor

Matriz de 50 objetivos posición/dígito (R1–R5 × 0–9), con marcadores de cinco familias descriptivas:
1. interaction
2. adaptive-memory
3. regime-memory
4. temporal-transition
5. contextual-memory

Clasifica cada objetivo como multi-familia, una familia, contradictorio o sin señal filtrada; expone marcadores, soporte, conflictos, estado de memoria adaptativa y ausencia actual como contexto.

## Panel integrado

- Abre desde el catálogo, fase 6.
- Descarga el CSV canónico publicado en la rama `research-core-v1`; no usa una copia sintética ni resultados fallback.
- Valida CSV y detiene el cálculo ante errores o gaps de concursos.
- Calcula SHA-256 del contenido recibido y muestra corte/rango.
- Heatmap R1–R5 × dígito con filtro por clasificación; selección de celda abre los marcadores y contradicciones.
- Barras/resumen por familia, contadores por clasificación y sección de procedencia.
- Actualización manual y estado de error visible.

## Limitaciones científicas

- Los filtros temporal/contextual del motor se ejecutan en scope all-history; por tanto el índice completo es exploratorio, no evidencia de validación independiente.
- La concordancia de familias no equivale a independencia, probabilidad, consenso predictivo ni señal de apuesta.
- El motor no modifica pesos, pools, memoria, pronósticos o ledger.
- No se ha acreditado aquí ejecución real de tests/build/CI ni inspección visual del navegador; el montaje requiere verificación automatizada y visual posterior al commit.
- La validación prospectiva, control de selección, concordancia observada vs. nula y soporte mínimo deben resolverse con ledger congelado y outcomes reales (fases 11–13).

## Checklist

- [x] Inventario motor / tests / runner / especificación.
- [x] Vista interactiva nueva.
- [x] Cálculo pesado trasladado a Web Worker para evitar congelar Firefox; se muestra estado de progreso y se puede cerrar/cancelar terminando el worker.
- [x] Vista montada en dashboard y catálogo clicable.
- [x] Fuente canónica, validación y huella.
- [ ] CI y build de la revisión actual tras el parche del Web Worker.
- [ ] Inspección visual del panel en preview.
- [ ] Paridad numérica runner vs. panel con el mismo snapshot.
- [ ] Control nulo de dependencia y multiplicidad en TRIS.
- [ ] Evaluación prospectiva congelada y suficiente.
- [ ] Cierre científico de la fase.
