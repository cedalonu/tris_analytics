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

## 8. Principio de interpretación

TRIS es un sorteo. La frecuencia histórica no demuestra que un dígito tenga mayor probabilidad futura. El IDA mide desempeño observado de selección bajo un protocolo definido; no demuestra causalidad, ventaja estable ni rentabilidad.
