# Fase 5 — Cambios por posición y calibración nula: auditoría de integración

**Rama:** `research-core-v1`  
**Estado:** motor y pruebas localizados; panel interactivo agregado; integración con outcomes reales y calibración empírica pendiente.

## Inventario

- Motor: `src/research/position-change-detector.ts`
- Calibración nula y alternativa: `src/research/position-change-null-simulation.ts`
- Pruebas de motor: `src/research/position-change-detector.test.ts`
- Pruebas de calibración: `src/research/position-change-null-simulation.test.ts`
- Runner local: `scripts/run-tris-position-change.ts`
- Panel: `src/PositionChangeNullCalibrationView.tsx`
- Montaje/navegación: `src/ResearchDashboard.tsx` y `src/ResearchPhaseCatalog.tsx`

## Evidencia de pruebas existentes

El detector tiene pruebas para: comportamiento estable, cambio abrupto persistente, cambio de un bloque, cambio gradual, spike aislado, recuperación, recuperación parcial, soporte insuficiente, separación por posición/configuración, outcomes duplicados, discrepancia posición/configuración y parámetros inválidos.

El simulador tiene pruebas de reproducibilidad por semilla, validación de opciones, tasas acotadas, autocorrelación y dependencia pareada, escenarios alternativos, latencia de detección y proyección familiar independiente.

## Integración implementada en este checkpoint

- Fase 5 se puede abrir desde el Centro de investigación.
- El panel permite variar número de réplicas, series por réplica, autocorrelación, dependencia pareada y solapamiento compartido.
- Ejecuta simulación nula y cuatro alternativas sintéticas (mejora/deterioro abrupto, mejora gradual y recuperación).
- Presenta falsas alertas por serie, persistencia, tasa familiar y resultados de detección/dirección/latencia.
- La salida se etiqueta explícitamente como sintética; no ajusta pools, memoria ni pronósticos.

## Pendientes obligatorios para cerrar

1. Build y CI de esta integración, con pruebas y despliegue.
2. Conectar el runner a la fuente canónica/ledger de outcomes resueltos y mostrar el reporte real, con corte, SHA y exclusiones.
3. Ejecutar auditoría nula realista: tasas base, bloques, autocorrelación, dependencia candidato-baseline, clústeres de señales, overlap y multiplicidad; reportar IC y sensibilidad.
4. Revisar cobertura/selección de configuración y control de falsas alarmas a nivel familiar; el supuesto independiente no sustituye escenarios correlacionados.
5. Paridad numérica entre CLI y panel, comprobación visual/runtime y checkpoint prospectivo.
6. Mantener deshabilitada cualquier adaptación automática hasta aprobar evidencia prospectiva.

**Interpretación:** el panel permite explorar y auditar el comportamiento sintético del detector; no demuestra que los cambios detectados en resultados reales sean predictivos ni que exista un régimen posicional físico.
