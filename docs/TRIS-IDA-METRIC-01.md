# Índice de Desempeño del Algoritmo (IDA) — TRIS

**Versión:** IDA-1.0  
**Estado:** especificación metodológica; pendiente de calcular el valor de referencia V1.  
**Ámbito:** propuestas posicionales TRIS. No mezclar con portafolios de familias ni con otros presupuestos.

## 1. Propósito

Fijar una métrica reproducible para comparar versiones del algoritmo bajo exactamente las mismas oportunidades, posiciones, presupuestos y cortes históricos. El IDA no es una probabilidad de ganar ni una garantía predictiva.

## 2. Métrica principal

Para una configuración fija (tamaño interno de pool, presupuesto de candidatos y conjunto de posiciones):

- (H_m): aciertos del algoritmo.
- (N_m): oportunidades evaluadas por el algoritmo.
- (H_b): aciertos del baseline pareado.
- (N_b): oportunidades evaluadas por el baseline, que deben ser las mismas que las del algoritmo.

Tasa del algoritmo: (R_m=H_m/N_m).  
Tasa del baseline: (R_b=H_b/N_b).

**IDA relativo al baseline:**

[
IDA=100\times\frac{R_m}{R_b}
]

Interpretación:
- 100: empate con el baseline.
- Mayor que 100: mejor tasa de acierto observada que el baseline.
- Menor que 100: peor tasa observada.
- No calculable si (R_b=0); en ese caso se informa la diferencia absoluta y los conteos, sin sustituir el denominador.

El baseline primario para la nueva propuesta será el consenso de los 14 pools, evaluado con el mismo presupuesto y las mismas posiciones. La referencia uniforme (presupuesto/10) se reportará como control secundario, nunca como sustituto del baseline primario.

## 3. Datos que siempre acompañan al IDA

El número nunca se publicará solo. Se mostrarán:
- aciertos / oportunidades para algoritmo y baseline;
- diferencia absoluta en puntos porcentuales;
- cobertura de oportunidades elegibles;
- intervalo de confianza de la tasa (Wilson) y de la diferencia pareada;
- número de concursos distintos y rango temporal;
- resultados por posición, presupuesto y tamaño interno de pool;
- hash del CSV, versión/commit del motor y fecha de generación;
- advertencias sobre datos faltantes, reconstrucción histórica o evaluación prospectiva.

No se deben comparar IDA calculados con presupuestos, muestras, cobertura o baselines distintos.

## 4. Evaluación histórica y prospectiva

Se conservarán dos tableros separados:

1. **Walk-forward histórico:** reconstrucción cronológica; cada pronóstico usa exclusivamente sorteos anteriores al objetivo. Sirve para comparar hipótesis y detectar sobreajuste. No sustituye la validación prospectiva.
2. **Prospectivo congelado:** guardar predicción, configuración, hash y fecha antes del sorteo; resolver solo contra el concurso exacto. No reconstruir predicciones omitidas ni modificar candidatos después de conocer resultados.

La evidencia de 20 sorteos es una ventana de seguimiento visual, no una muestra suficiente para promover una versión.

## 5. Regla de promoción de versión

Una versión nueva no reemplaza a la vigente por un IDA puntual más alto. Debe cumplir todos estos controles:

- comparación pareada con el mismo baseline, presupuesto, posiciones y oportunidades;
- diferencia positiva cuyo intervalo de confianza no incluya cero en la evaluación de confirmación;
- mejora que no dependa de una sola posición, un solo presupuesto o un único bloque temporal;
- cobertura no inferior de forma material; toda diferencia de cobertura se explica;
- resultados reproducibles con el mismo hash de datos y commit;
- corrección por comparaciones múltiples cuando se prueben muchas variantes;
- confirmación prospectiva congelada antes de declararse versión vigente.

Como mínimo operativo inicial, exigir una ventana de confirmación prospectiva de 200 concursos completos y al menos 1,000 oportunidades válidas pareadas; si no se alcanza, el estado será **evidencia insuficiente**, no aprobado. Estos umbrales son gates de gobernanza iniciales y podrán endurecerse, pero no relajarse después de observar un resultado desfavorable.

## 6. Estados oficiales

- **Experimental:** hipótesis o variante en investigación.
- **Candidata:** supera pruebas técnicas y walk-forward; aún sin confirmación prospectiva suficiente.
- **En validación prospectiva:** predicciones congeladas y seguimiento activo.
- **Vigente:** supera todos los criterios de promoción y queda fijada con commit y hash.
- **Retirada:** no supera los controles o queda superada; su evidencia se conserva.

## 7. Línea base V1

La versión actual se etiqueta **V1 experimental**. Su IDA queda **pendiente** hasta completar el benchmark cronológico de la propuesta integrada/meta-mezcla y calcularlo frente al consenso de pools con el mismo presupuesto. No se debe usar el resultado del portafolio congelado de 20 familias como si fuera el desempeño de V1: son sistemas y oportunidades diferentes.

El primer IDA publicado debe incluir una fila por tamaño interno de pool y presupuesto. Se podrá elegir una configuración operativa después de revisar la matriz completa, pero no seleccionar retrospectivamente la combinación más favorable y presentarla como rendimiento general.
\n## 8. Principio de interpretación\n\nTRIS es un sorteo. La frecuencia histórica no demuestra que un dígito tenga mayor probabilidad futura. El IDA mide desempeño observado de selección bajo un protocolo definido; no demuestra causalidad, ventaja estable ni rentabilidad.\n

## 9. Primera medición histórica de V1 (30-11-2026)

Se recuperó el artefacto del benchmark walk-forward ejecutado sobre 25,985 sorteos (concurso 11033–37017), con 150 objetivos cronológicos muestreados, cinco posiciones, tamaños internos de pool 3/5/8 y presupuestos 2/3/5/8/10.

Para evitar que el presupuesto 10 (que cubre necesariamente los diez dígitos y por tanto produce 100% para todos) infle la métrica, la lectura agregada principal excluye presupuesto 10. En los presupuestos 2/3/5/8, cada variante acumula 9,000 oportunidades de configuración-posicionamiento:

| Variante | Aciertos | Oportunidades | Tasa | IDA histórico vs consenso |
|---|---:|---:|---:|---:|
| Consenso 14 pools (baseline) | 4,079 | 9,000 | 45.32% | 100.00 |
| Meta-mezcla V1 | 3,960 | 9,000 | 44.00% | **97.08** |
| Adaptativa | 3,993 | 9,000 | 44.37% | 97.89 |
| Continuidad | 3,954 | 9,000 | 43.93% | 96.94 |
| Transición | 4,008 | 9,000 | 44.53% | 98.26 |
| Equilibrio | 3,963 | 9,000 | 44.03% | 97.16 |

**Lectura:** el IDA histórico agregado de la meta-mezcla V1 es **97.08**, es decir, su tasa observada quedó 1.32 puntos porcentuales por debajo del consenso de los 14 pools. En esta evaluación no superó al baseline.

Este agregado es una síntesis descriptiva de una matriz: las oportunidades se repiten entre presupuestos anidados, tamaños de pool y objetivos comunes, por lo que no deben tratarse como 9,000 observaciones independientes para construir un intervalo de confianza global. La inferencia debe apoyarse en comparaciones pareadas por concurso y confirmación temporal independiente.

El benchmark incluyó 150 objetivos reconstruidos cronológicamente, no predicciones congeladas antes de cada sorteo. Por ello **97.08 es IDA-HIST-V1 provisional, no el IDA prospectivo oficial ni una estimación de probabilidad futura**. El baseline queda fijado en 100. La V1 permanece experimental; no se promueve ni se retira solo con esta evaluación.

La matriz por configuración muestra variación: la meta-mezcla alcanzó IDA 101.87 en pool 5/presupuesto 8, pero la diferencia pareada no fue significativa (p=0.4026); en pool 8/presupuesto 8 obtuvo IDA 94.88 (p=0.0060), resultado exploratorio sujeto a comparaciones múltiples. No se seleccionará una configuración aislada como prueba de superioridad.


## 10. Diseño experimental V2 — consenso parcial y ablation de señales

La V1 ya usa un consenso parcial por conteo de votos de los 14 pools: cada dígito recibe de 0 a 14 votos y se ordena por soporte; no se exige unanimidad. La investigación V2 hace explícitos los niveles de quorum 2, 4, 7 y 10, sin confundir quorum con unanimidad.

Se agregó un benchmark cronológico que compara, en los mismos concursos, posiciones, tamaños de pool (3/5/8) y presupuestos (2/3/5/8):
- consenso parcial por votos;
- quorum 2/4/7/10;
- sensibilidad leave-one-pool-out para cada uno de los 14 pools;
- Contorno Z por separado: nivel, movimiento absoluto y dirección firmada;
- combinaciones Z nivel + movimiento, pool + Z, equilibrio solo y ranking completo V1.

Cada estrategia se compara pareadamente con el consenso parcial de los 14 pools. El informe incluye IDA, diferencia en puntos porcentuales, intervalo bootstrap agrupado por concurso, prueba de permutación de signos y ajuste Holm dentro de cada combinación de tamaño de pool y presupuesto.

**Control de degeneración:** no usar tamaño de pool 10 para medir votos de consenso. Si cada uno de los 14 pools contiene los diez dígitos, todos reciben 14 votos y el consenso pierde capacidad de discriminación. Por eso la matriz V2 usa tamaños 3, 5 y 8. El tamaño 10 puede conservarse para otros análisis de ranking, pero no como prueba del valor del consenso entre pools.

Contorno F (frecuencias por dígito/posición en ventanas 10/20/50/100 y persistencia) queda separado como hipótesis futura. No se mezclará con Z hasta medir F-only, Z-only y Z+F con el mismo protocolo.

El benchmark y los módulos son experimentales hasta que CI publique los informes y sus resultados sean revisados. Ninguna variante se promueve por el mejor renglón aislado; la selección de V2 debe ser robusta entre posiciones, presupuestos, tamaños de pool y bloques temporales, y después confirmarse en el ledger prospectivo congelado.
