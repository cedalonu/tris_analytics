# R3 · Protocolo oficial de comparación walk-forward histórica

## Configuraciones congeladas

1. `v3-consensus-equilibrium`: referencia V3, Consenso + Equilibrio.
2. `motor-m1-m2-w100`: motor M1 + M2, ventana 100.
3. `motor-m3-w200`: motor M3, ventana 200.

Las tres configuraciones producen cinco dígitos distintos para R3 y se comparan sobre los mismos concursos objetivo y los mismos cortes históricos.

## Método

Para cada concurso objetivo:
- Construir el histórico solo con concursos anteriores.
- Generar las tres propuestas de forma determinista.
- Registrar las propuestas y huellas antes de consultar el resultado objetivo.
- Comparar cada propuesta contra el R3 real.
- Avanzar un concurso y repetir.

No se requiere esperar concursos futuros. El histórico walk-forward es la evaluación principal. Debe identificarse como retrospectivo cronológico, no como prospectivo real.

## Resultados de la evaluación disponible

Evaluación sobre 250 objetivos walk-forward:
- V3 Consenso + Equilibrio: 131/250 = 52.40%.
- M1 + M2, ventana 100: 142/250 = 56.80%.
- M3, ventana 200: 140/250 = 56.00%.

Estas cifras son estimaciones puntuales, no prueba concluyente de superioridad. Para M1+M2 frente a V3: 63 victorias, 52 derrotas y 135 empates; p pareado = 0.351; IC bootstrap pareado 95% de la diferencia: [-4.0, +12.8] pp. Para M3 frente a V3: p pareado = 0.474; IC 95%: [-5.2, +12.4] pp. Tras Benjamini–Hochberg sobre 90 configuraciones exploradas no hubo configuración significativa.

## Regla de decisión

- Mantener V3 como referencia/principal mientras no exista evidencia histórica robusta para sustituirlo.
- Mantener M1+M2/100 y M3/200 como candidatos experimentales.
- No modificar parámetros dentro de la muestra de evaluación.
- Para una promoción, exigir replicación en holdout cronológico separado, comparación pareada, intervalos, estabilidad por bloques y corrección de pruebas múltiples.
- No imponer un mínimo de sorteos prospectivos futuros como condición de decisión.

## Ledger prospectivo

El ledger `forecasts.jsonl` / `results.jsonl` puede seguir utilizándose como registro adicional y auditoría de pronósticos congelados. Su ejecución, ausencia de resultados o número de sorteos pendientes no bloquea ni reemplaza la evaluación histórica walk-forward. No se deben sumar sus observaciones a las históricas como si fueran una muestra idéntica o independiente.

## Métricas y trazabilidad

Informar CP@5, fracción aciertos/objetivos, diferencia pareada, victorias/derrotas/empates, intervalos, p-values ajustados, estabilidad por bloques, rango de concursos, hash de datos y versión de código. No inferir probabilidades de sorteo ni garantías a partir de CP@5.