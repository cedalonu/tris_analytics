# Estándar oficial para medir el desempeño del algoritmo TRIS

## Propósito

Comparar versiones con evaluación histórica cronológica reproducible. La evaluación walk-forward es el criterio principal y suficiente para la decisión técnica; no se exige esperar sorteos futuros para cerrar una comparación. La evidencia histórica no se debe etiquetar como prospectiva ni interpretarse como garantía de resultados futuros.

## Indicador principal: Cobertura Posicional @5 (CP@5)

Para cada sorteo objetivo y posición R1–R5:
- El algoritmo produce exactamente cinco dígitos candidatos distintos.
- Se cuenta un acierto si el dígito ganador de esa posición está entre los cinco candidatos.
- CP@5 = aciertos / (sorteos evaluados × 5) × 100.

Reportar porcentaje y fracción. La referencia aleatoria uniforme teórica es 50% por posición; no sustituye comparaciones empíricas pareadas.

## Protocolo oficial: walk-forward histórico

1. Ordenar por CONCURSO e ignorar ID.
2. Para cada objetivo, generar la propuesta usando solo sorteos anteriores.
3. Congelar la propuesta antes de leer el resultado objetivo.
4. Resolverla únicamente contra el resultado real de ese objetivo.
5. Mantener idénticos objetivos, cortes, presupuesto, parámetros de evaluación y reglas para todas las versiones.
6. Informar rango de concursos, cantidad de objetivos, huecos, duplicados, calentamiento, hash del CSV y versión del código.
7. Usar todos los objetivos elegibles siempre que sea posible. Si se toma una muestra, fijar y documentar método y semilla antes de evaluar.
8. Separar discovery, validation y holdout cronológico cuando se exploran o ajustan variantes. No optimizar sobre el holdout.
9. Conservar resultados negativos, configuraciones y reportes; no reescribir predicciones después de conocer el resultado.

La validación walk-forward reconstruida históricamente es retrospectiva, aunque cada objetivo respete el orden temporal. No se debe llamar prospectiva congelada.

## Comparación y estadística obligatorias

- CP@5 global y por posición.
- Aciertos por sorteo y distribución de 0 a 5.
- Cobertura 4/5 y 5/5.
- Diferencia pareada por sorteo contra la versión vigente y contra el baseline de consenso.
- Intervalo de confianza pareado del 95%, conteos de victorias/derrotas/empates y prueba pareada apropiada.
- Estabilidad por bloques cronológicos y, cuando proceda, por regímenes.
- Corrección por comparaciones múltiples (Holm o Benjamini–Hochberg según el diseño).
- Comparación teórica con el 50% aleatorio, claramente separada del baseline empírico.

No confundir CP@5 con la probabilidad de acertar una combinación completa de cinco dígitos.

## Regla de decisión de versión

Una alternativa puede ser promovida a candidata si:
1. Mejora al menos 2 puntos porcentuales absolutos en CP@5 frente a la versión vigente, bajo el mismo protocolo.
2. La diferencia pareada es positiva y su intervalo del 95% no incluye cero.
3. La mejora sobrevive la corrección por comparaciones múltiples aplicable.
4. No presenta deterioro material y persistente en una posición.
5. La mejora se mantiene en bloques cronológicos separados y en un holdout histórico que no se haya usado para ajustar la variante.
6. Pasa integridad de datos, ausencia de fuga temporal, TypeScript, pruebas y build.

Si los intervalos incluyen cero o los resultados no son estables, el modelo queda como experimental/candidato no concluyente, aunque tenga el mayor porcentaje puntual. **No se exige una espera prospectiva de 100 sorteos.** La validación prospectiva congelada puede mantenerse como monitoreo adicional, nunca como bloqueo obligatorio de la decisión.

El umbral de +2 pp es una regla práctica predefinida, no una garantía predictiva ni de rentabilidad.

## Registro obligatorio por versión

- ID y hash de código.
- Hash, rango y corte del CSV.
- Objetivos evaluados, calentamiento y particiones.
- Perfil (pool interno 3, presupuesto 5) y parámetros.
- CP@5 global y por posición, intervalo y tamaño muestral.
- Diferencia pareada, victorias/derrotas/empates y baseline.
- Corrección por comparaciones múltiples y estabilidad por bloques.
- Limitaciones, estado y decisión: experimental, candidata, aprobada o retirada.

## Nota interpretativa

Un mejor resultado histórico walk-forward demuestra mejor desempeño dentro de esa evaluación concreta; no prueba que el proceso sea predecible ni asegura que mantendrá su ventaja en sorteos futuros.