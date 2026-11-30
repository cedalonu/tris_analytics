# Estándar oficial para medir el desempeño del algoritmo TRIS

## Propósito

Establecer una métrica estable para comparar V1, V2 y versiones posteriores. Ninguna versión sustituye a la vigente por una mejora aparente en una ventana pequeña o por cambiar el tamaño de sus propuestas.

## Indicador principal: Cobertura Posicional @5 (CP@5)

Para cada sorteo objetivo y cada posición R1–R5:

- El algoritmo debe producir exactamente cinco dígitos candidatos distintos para esa posición.
- Se cuenta un acierto si el dígito ganador real de esa posición está entre esos cinco candidatos.
- CP@5 = aciertos posicionales / (sorteos evaluados × 5) × 100.

El resultado siempre se presenta como porcentaje y también como fracción (por ejemplo, aciertos/observaciones). La referencia aleatoria uniforme es 5/10 = 50% por posición. Esta referencia es teórica; no reemplaza la comparación empírica contra el consenso de los 14 pools.

### Perfil oficial fijo

- Tamaño interno del pool: **3** (valor predeterminado actual del panel).
- Presupuesto de propuesta: **5 dígitos por posición**.
- Posiciones: R1, R2, R3, R4 y R5.
- Comparador principal: consenso de los 14 pools con el mismo presupuesto de cinco dígitos.
- Referencia secundaria: selección aleatoria uniforme, 50%.

Este perfil es el punto de referencia entre versiones. Los demás tamaños internos (5 y 8) y presupuestos (2, 3, 8 y 10) se conservan como análisis de sensibilidad; no se mezclan con la métrica oficial.

## Indicadores secundarios obligatorios

1. CP@5 desglosada por posición R1–R5.
2. Aciertos por sorteo: de 0 a 5 posiciones cubiertas; informar promedio y distribución.
3. Cobertura exacta 5/5 y cobertura 4/5 por sorteo.
4. Diferencia pareada frente al consenso de pools, calculada sobre los mismos sorteos y posiciones.
5. Intervalo de confianza del 95% y número de sorteos/observaciones.
6. Rendimiento por régimen (concentración, dispersión, transición y mixto), solo cuando el tamaño de muestra sea suficiente.
7. Comparación contra el azar uniforme del 50%.

No se debe confundir cobertura posicional con probabilidad de que salga una combinación completa de cinco dígitos.

## Protocolo de evaluación

### A. Evaluación histórica walk-forward

- Ordenar por CONCURSO; ignorar el campo ID.
- Para cada sorteo objetivo, usar exclusivamente resultados anteriores.
- Generar y guardar las propuestas antes de consultar el resultado objetivo.
- Mantener el mismo conjunto de sorteos, el mismo perfil oficial y las mismas reglas para todas las versiones.
- Reportar el número de sorteos, primer y último concurso, datos faltantes, duplicados y hash del CSV.
- La ventana de 20 sorteos del dashboard es monitoreo reciente, no evidencia suficiente para declarar ganadora una versión.
- Usar, cuando sea posible, todos los objetivos históricos elegibles. Si se usa una muestra, documentar método y semilla y conservar idéntica muestra entre versiones.

### B. Evaluación prospectiva congelada

- Guardar la propuesta V1/V2 antes de cada sorteo y no modificarla después.
- Incorporar el resultado solo después de que la propuesta quede registrada.
- No reconstruir ni sobrescribir pronósticos pasados con el algoritmo nuevo.
- Separar claramente evidencia histórica reconstruida y evidencia prospectiva congelada.

## Regla para implementar una nueva versión

Una versión nueva se considera candidata, no sustituta, hasta cumplir todo lo siguiente:

1. Mejora de al menos **2 puntos porcentuales absolutos** en CP@5 frente a la versión vigente, en el perfil oficial.
2. Diferencia pareada positiva frente a V1 y frente al consenso de pools, con intervalo de confianza del 95% que no incluya cero.
3. La comparación estadística debe corregir las pruebas múltiples cuando se exploran varias posiciones, tamaños de pool, presupuestos o variantes (por ejemplo, Holm).
4. No presentar un deterioro material y persistente en una posición particular; informar siempre el desglose R1–R5.
5. Mantener la mejora en una evaluación prospectiva congelada de al menos **100 sorteos**. Si no hay evidencia suficiente, la versión permanece en revisión.
6. Pasar pruebas de integridad de datos, ausencia de fuga temporal, compilación y pruebas automatizadas.

El umbral de +2 puntos porcentuales es un criterio práctico predefinido para evitar cambiar de versión por fluctuaciones mínimas; no es una garantía de rentabilidad ni de capacidad predictiva.

## Registro oficial por versión

Cada versión debe conservar:

- Identificador y hash del código.
- Hash y rango del CSV.
- Fecha de corte y número de sorteos evaluados.
- Perfil oficial (pool interno 3, presupuesto 5).
- CP@5 global, CP@5 por posición e intervalo de confianza.
- Diferencia pareada contra V1 y contra consenso de pools.
- Resultados de sensibilidad y corrección por comparaciones múltiples.
- Resultados prospectivos congelados.
- Decisión: experimental, candidata, aprobada o retirada.

## Estado inicial

**V1 es la versión de referencia provisional.** Su valor numérico oficial de CP@5 debe salir de la primera ejecución reproducible de este protocolo sobre el CSV canónico. No se asigna una cifra antes de leer el reporte generado; el 50% es únicamente la referencia aleatoria teórica.
