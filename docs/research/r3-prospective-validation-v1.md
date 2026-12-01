# R3 · Protocolo oficial de comparación walk-forward histórica

## Configuraciones congeladas

1. `v3-consensus-equilibrium`: referencia V3, Consenso + Equilibrio.
2. `motor-m1-m2-w100`: motor M1 + M2, ventana 100.
3. `motor-m3-w200`: motor M3, ventana 200.

Las tres configuraciones producen cinco dígitos distintos para R3 y se comparan sobre los mismos concursos objetivo y los mismos cortes históricos.

## Método

Para cada concurso objetivo:
- Construir el histórico solo con concursos anteriores.
- Generar las propuestas de forma determinista.
- Comparar cada propuesta contra el R3 real.
- Avanzar un concurso y repetir.

No se requiere esperar concursos futuros. El histórico walk-forward es la evaluación principal. Debe identificarse como retrospectivo cronológico, no como prospectivo real.

## Ablación inicial · 250 objetivos

- V3 Consenso + Equilibrio: 131/250 = 52.40%.
- M1 + M2, ventana 100: 142/250 = 56.80%.
- M3, ventana 200: 140/250 = 56.00%.

Estas cifras son estimaciones puntuales, no prueba concluyente de superioridad. Para M1+M2 frente a V3: 63 victorias, 52 derrotas y 135 empates; p pareado = 0.351; IC bootstrap pareado 95% de la diferencia: [-4.0, +12.8] pp. Para M3 frente a V3: p pareado = 0.474; IC 95%: [-5.2, +12.4] pp. Tras Benjamini–Hochberg sobre 90 configuraciones exploradas no hubo configuración significativa.

## Validación anidada cronológica · ejecución 2026-12-01

**Estado: completada correctamente** en GitHub Actions, run [46732928905](https://github.com/cedalonu/tris_analytics/actions/runs/46732928905), commit `ce6b0356e6453da36d1f515ac34cdc89d17effb8`.

- Fuente: `data/canonical/Tris.csv`; 25,990 concursos, del 11033 al 37022.
- SHA-256: `88303a95444eb09a2082335d41a5e5f51190f3150f41f53803eb7b4fadcc9ceb`.
- Particiones cronológicas disjuntas: discovery 15,444 objetivos (60%, concursos 11183–26626); validation 5,198 (20%, 26627–31824); holdout 5,198 (20%, 31825–37022).
- Discovery exploró 75 configuraciones: 15 subconjuntos no vacíos de M0–M3 por cinco ventanas (20, 50, 100, 200 y 500). Se pasó una shortlist de cinco a validation y sólo el ganador de validation se evaluó en holdout.
- Mejor discovery: M1+M3, ventana 500, 7,887/15,444 = 51.07% CP@5.
- Ganador de validation: M0+M1+M3, ventana 50, 2,659/5,198 = 51.15% CP@5. V3 en validation: 2,610/5,198 = 50.21%.
- Holdout bloqueado: M0+M1+M3, ventana 50 = 2,637/5,198 = 50.73%; V3 = 2,627/5,198 = 50.54%.
- Diferencia holdout: +0.19 pp. Comparación pareada: 1,313 victorias, 1,303 derrotas y 2,582 empates; McNemar exacto p=0.8603; IC bootstrap pareado 95% [-1.85, +2.12] pp.

**Decisión:** la candidata seleccionada no demuestra superioridad en holdout, no alcanza el umbral de +2 pp y su intervalo incluye cero. V3 Consenso + Equilibrio permanece como configuración principal. M0+M1+M3/50 queda experimental. El holdout fue consultado una sola vez y no se utilizó para reajustar ni seleccionar.

El informe íntegro reproducible se publicó como artefacto `r3-walk-forward-split-report` en la ejecución indicada.

## Regla de decisión

- Mantener V3 como referencia/principal mientras no exista evidencia histórica robusta para sustituirlo.
- Mantener alternativas no concluyentes como experimentales.
- No modificar parámetros dentro de la muestra de evaluación.
- Para una promoción, exigir mejora absoluta de al menos +2 pp, comparación pareada con intervalo que excluya cero, estabilidad por bloques, corrección de pruebas múltiples y validación cronológica separada no usada para ajustar.
- No imponer un mínimo de sorteos prospectivos futuros como condición de decisión.

## Ledger prospectivo

El ledger `forecasts.jsonl` / `results.jsonl` puede seguir utilizándose como registro adicional y auditoría de pronósticos congelados. Su ejecución, ausencia de resultados o número de sorteos pendientes no bloquea ni reemplaza la evaluación histórica walk-forward. No se deben sumar sus observaciones a las históricas como si fueran una muestra idéntica o independiente.

## Métricas y trazabilidad

Informar CP@5, fracción aciertos/objetivos, diferencia pareada, victorias/derrotas/empates, intervalos, p-values ajustados, estabilidad por bloques, rango de concursos, hash de datos y versión de código. No inferir probabilidades de sorteo ni garantías a partir de CP@5.
