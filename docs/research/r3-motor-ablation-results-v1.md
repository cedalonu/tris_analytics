# R3 · Resultados de ablación de motores V1

Fecha de ejecución: 2026-12-01  
Rama: `research-core-v1`  
Workflow: [R3 motor ablation](https://github.com/cedalonu/tris_analytics/actions/runs/46721469942)  
Commit evaluado: `f10e5a86611e896b80672e7dbf5c556e96fee958`

## Diseño

- Fuente canónica: 25,990 concursos, del 11033 al 37022.
- 250 objetivos cronológicos equiespaciados.
- Entrenamiento mínimo: 150 concursos anteriores al objetivo.
- Posición: R3.
- Tamaño de pool: 3.
- Presupuesto: 5 dígitos.
- Referencia: V3, Consenso + Equilibrio.
- Se evaluaron los 15 subconjuntos no vacíos de M0–M3 en seis ventanas: 20, 50, 100, 200, 500 incrementos e historial completo (90 configuraciones).
- Cada propuesta se calculó solo con concursos anteriores a su objetivo.

## Resultado principal

| Configuración | Aciertos | CP@5 | Diferencia vs V3 |
|---|---:|---:|---:|
| V3 Consenso + Equilibrio | 131/250 | 52.40% | Referencia |
| M1 + M2, ventana 100 | 142/250 | 56.80% | +4.40 pp |
| M3, ventana 200 | 140/250 | 56.00% | +3.60 pp |
| M0 + M1, ventana 100 | 138/250 | 55.20% | +2.80 pp |
| M0, historial completo | 137/250 | 54.80% | +2.40 pp |
| M0 + M1 + M2 + M3, historial completo | 137/250 | 54.80% | +2.40 pp |

Mejor configuración observada: M1 + M2 con 100 incrementos. Su CP@5 por bloques de 50 objetivos fue 60%, 64%, 48%, 60% y 52%. La diferencia por bloque frente a V3 fue +6, 0, +2, +12 y +2 puntos porcentuales.

Mejor configuración individual por motor:
- M0: historial completo, 54.80%.
- M1: ventana 20, 54.00%.
- M2: ventana 100, 54.40%.
- M3: ventana 200, 56.00%.

## Contraste estadístico

Para M1 + M2 / 100 frente a V3:
- 63 objetivos ganados por la configuración candidata.
- 52 objetivos ganados por V3.
- 135 empates.
- Diferencia observada: +4.40 pp.
- Prueba exacta pareada de McNemar/binomial sobre los 115 pares discordantes: p = 0.351.
- IC bootstrap pareado del 95% para la diferencia: [-4.0, +12.8] pp.
- IC Wilson del 95% para el CP@5 absoluto: 50.6%–62.8%.

Para M3 / 200 frente a V3:
- 67 victorias, 58 derrotas y 125 empates.
- Diferencia observada: +3.60 pp.
- p pareada = 0.474.
- IC bootstrap pareado del 95%: [-5.2, +12.4] pp.

Se contrastaron 90 configuraciones sobre los mismos objetivos. La corrección Benjamini–Hochberg para las 90 comparaciones no deja ninguna configuración estadísticamente significativa (el menor p ajustado es 1.00). El ranking de la tabla es exploratorio y tiene sesgo de selección del máximo.

## Decisión

**No sustituir V3 todavía.** Los mejores resultados puntuales son interesantes, pero sus intervalos incluyen cero y no resisten la corrección por comparaciones múltiples. El resultado no demuestra que los motores mejoren la capacidad predictiva futura.

Mantener:
- R3 principal: V3 Consenso + Equilibrio.
- M1 + M2 / 100 y M3 / 200: hipótesis experimentales, no candidatas de producción.

## Siguiente fase

1. Congelar V3, M1 + M2 / 100 y M3 / 200 como tres propuestas separadas.
2. Registrar predicciones antes de conocer cada resultado oficial.
3. Evaluar sin reajustar ventanas ni motores durante el periodo prospectivo.
4. Revisar CP@5, diferencias pareadas, estabilidad por bloques y cobertura después de acumular al menos 100 objetivos prospectivos.
5. Promover una alternativa solo si supera el estándar de evidencia del proyecto.

## Reproducibilidad

- Ejecutor: `scripts/run-tris-r3-motor-ablation.ts`
- Generador: `src/research/r3-motor-generator.ts`
- Pruebas: `src/research/r3-motor-generator.test.ts`
- Workflow: `.github/workflows/r3-motor-ablation.yml`
- Artefacto de Actions: `r3-motor-ablation`
