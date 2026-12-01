# R3 · Protocolo de validación prospectiva congelada

## Configuraciones registradas

1. `v3-consensus-equilibrium`: referencia V3, Consenso + Equilibrio.
2. `motor-m1-m2-w100`: motor puro, M1 + M2, ventana de 100 incrementos.
3. `motor-m3-w200`: motor puro, M3, ventana de 200 incrementos.

Todas generan cinco dígitos distintos para R3, con poolSize=3 como contexto de la referencia V3 y presupuesto de cinco candidatos.

## Operación

Ejecutar `npm run research:r3-prospective -- data/canonical/Tris.csv` después de cada actualización validada de la fuente. En cada ciclo se resuelven predicciones anteriores cuyo CONCURSO ya aparece y se congela únicamente el concurso siguiente. No se rellenan pronósticos pasados.

El ledger append-only conserva `forecasts.jsonl` y `results.jsonl`. Cada pronóstico incluye el SHA-256 del CSV fuente, el SHA-256 del historial previo, el último concurso usado, la fecha de generación, el objetivo y los cinco candidatos. La resolución exige que el historial anterior reproduzca exactamente su huella.

## Métrica y decisión

CP@5 se calcula como aciertos R3 divididos entre sorteos prospectivos resueltos. La comparación principal es pareada contra V3 en los mismos concursos. No se modifica ninguna configuración después de observar resultados. No se declara superioridad antes de 100 sorteos prospectivos comunes; el umbral no sustituye la revisión de intervalos de confianza pareados y estabilidad temporal.

El ciclo programado del repositorio consulta y valida la fuente. La disponibilidad real de un resultado depende de cuándo lo publique el proveedor; una ejecución sin nuevo concurso no inventa ni duplica pronósticos.
