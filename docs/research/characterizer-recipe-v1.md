# Receta del caracterizador TRIS — versión 1

**Estado:** propuesta metodológica de investigación; no es un modelo predictivo aprobado.  
**Rama:** `research-core-v1`.  
**Producción:** sin cambios.  
**Corte de referencia inicial:** concurso 37018; 25,986 filas; snapshot SHA-256 `4e110371f3aaedb563d8bd36de19009afa11dc40565e440ece25856440456134`.

## 1. Propósito

Construir una representación reproducible del estado observable del proceso TRIS que sirva como fundamento de un modelo predictivo posterior.

El caracterizador no se define por la cantidad de indicadores que produce. Se define por su capacidad para:
1. describir propiedades relevantes del sorteo;
2. medir relaciones entre esas propiedades;
3. distinguir señal estable de variación compatible con azar;
4. asignar una descripción prospectiva usando solo información disponible antes del sorteo objetivo;
5. aportar información incremental verificable frente a referencias sencillas.

No se presupone que el sorteo tenga memoria, dependencia, ciclos o regímenes. Cada hipótesis debe poder resultar negativa.

## 2. Separación obligatoria de dos objetos

### 2.1 Caracterización retrospectiva

Describe el sorteo ya observado (Y_t). Puede usar sus cinco dígitos para medir distribución, concentración, diversidad, simetría, patrones y relaciones internas.

Su propósito es explicar y organizar observaciones. Por sí sola no constituye una entrada válida para predecir ese mismo sorteo.

### 2.2 Estado prospectivo

Describe la información disponible antes del sorteo objetivo (t), usando exclusivamente (Y_1,…,Y_{t-1}) y metadatos conocidos antes del cierre.

Toda variable debe registrar:
- `targetDrawId`;
- `sourceStartDrawId`;
- `sourceEndDrawId`;
- método y parámetros;
- hash y versión del dataset;
- timestamp de generación.

Regla de causalidad temporal: `sourceEndDrawId < targetDrawId`. Si no se puede demostrar, el dato no entra al caracterizador prospectivo.

## 3. Ingredientes existentes que se deben reutilizar

El inventario inicial no crea módulos duplicados. Debe conciliar, como mínimo, estas familias existentes:

| Familia | Componentes ya localizados | Función en la receta |
|---|---|---|
| Descriptiva | frecuencia, diversidad, entropía, concentración | describir la distribución |
| Posicional | perfiles, cambios, coordinación, secuencias | describir cada posición y su relación |
| Temporal | persistencia, transiciones, puntos de cambio, regímenes | describir evolución y estabilidad |
| Conjunta | motivos estructurales, interacciones posicionales, dependencia de dígitos | medir relaciones multivariadas |
| Pools y señales | 14 pools, consenso, redundancia, complementariedad | evaluar cobertura y aporte incremental |
| Evidencia | controles nulos, bootstrap, walk-forward, estabilidad | separar hallazgo de artefacto |
| Calidad e integración | INA, ICT, IDA, ledger y catálogo de fases | medir integridad, cobertura y desempeño sin mezclar conceptos |

ICT, IDA, cobertura de caracterización y capacidad predictiva son métricas distintas. No se sustituyen ni se combinan en un único porcentaje.

## 4. Receta operativa

### Paso A — Inventario de evidencia

Para cada fase o módulo registrar por separado:
- documentación localizada;
- motor ejecutado y versión;
- entrada canónica, corte y hash;
- salida producida y parámetros;
- visualización montada;
- binding de datos;
- paridad numérica motor–vista;
- pruebas y workflow que lo respaldan;
- limitaciones y estado: localizado, ejecutado, validado, replicado o prospectivo.

La existencia de un archivo no demuestra ejecución. La ejecución no demuestra paridad. La paridad no demuestra utilidad predictiva.

### Paso B — Catálogo de características

Cada característica debe tener definición matemática, unidad, rango, denominador, ventana, disponibilidad temporal, tratamiento de faltantes y familia conceptual.

Registrar también su dependencia con otras características. Dos indicadores altamente redundantes no cuentan como dos dimensiones independientes del sorteo.

### Paso C — Relaciones

Evaluar las relaciones dentro de cada sorteo y entre sorteos:
- dependencia categórica entre posiciones;
- coocurrencia y cambios conjuntos;
- motivos y transiciones;
- estabilidad entre bloques;
- dependencia condicionada por estados definidos únicamente con pasado.

Los controles deben corresponder a la hipótesis: permutación marginal para asociación sin alineación, desplazamiento temporal para preservar orden cíclico cuando proceda, y bootstrap por bloques para no tratar observaciones temporales como independientes.

### Paso D — Vector de caracterización

Construir una representación por sorteo con dimensiones interpretables y trazables. No sumar indicadores heterogéneos sin justificar escalas y pesos.

Separar:
- vector retrospectivo del sorteo observado;
- vector prospectivo del estado previo;
- metadatos de calidad y suficiencia.

### Paso E — Estados o configuraciones

Explorar agrupaciones solo después de controlar escalas, redundancia y estabilidad. Los estados deben:
- definirse con datos de descubrimiento;
- tener reglas explícitas de asignación;
- asignarse a validación sin reajustar etiquetas;
- admitir estado desconocido o transición;
- compararse contra una referencia sin estados.

No llamar “régimen real” a una etiqueta exploratoria.

### Paso F — Reconstrucción y validación

Medir dos objetivos separados:

**Fidelidad descriptiva:** qué tan bien la representación resume propiedades observadas del sorteo.

**Información prospectiva:** si el estado calculado antes del sorteo mejora una tarea predictiva definida frente a baselines y controles.

La segunda requiere walk-forward estricto y, finalmente, pronósticos prospectivos congelados. Una buena reconstrucción retrospectiva no prueba predictibilidad.

## 5. Diseño de experimentos

| Experimento | Pregunta | Salida requerida |
|---|---|---|
| E0. Auditoría de evidencia | ¿Qué está realmente ejecutado y conectado? | matriz fase → motor → salida → vista → paridad |
| E1. Redundancia | ¿Cuántas dimensiones distintas tenemos? | matriz de dependencia y grupos redundantes |
| E2. Interacción | ¿Qué relaciones sobreviven a controles adecuados? | relaciones observadas, nulos, FDR y estabilidad |
| E3. Configuraciones | ¿Existen estados reproducibles sin imponerlos? | reglas aprendidas en descubrimiento y asignación en validación |
| E4. Estabilidad | ¿Las características persisten en bloques temporales? | degradación, cambio y replicación |
| E5. Aporte predictivo | ¿La caracterización añade información sobre el baseline? | ablaciones pareadas, intervalos, controles y prueba prospectiva |

## 6. Reglas de evaluación

1. Usar cortes cronológicos; nunca dividir aleatoriamente sorteos cuando eso permita fuga temporal.
2. Fijar hipótesis, ventanas, métricas y controles antes de leer el resultado de validación.
3. Ajustar multiplicidad dentro de cada familia de hipótesis y declarar la exploración acumulada.
4. Reportar conteos, denominadores, cobertura, intervalos y diferencias pareadas; no publicar porcentajes aislados.
5. Comparar con referencias simples y controles nulos de igual presupuesto/soporte.
6. Preservar resultados negativos.
7. No promover por el mejor renglón, una sola posición, una ventana corta o una métrica elegida después.
8. No usar resultados futuros, ni siquiera para seleccionar ventanas, umbrales, pesos o etiquetas retrospectivamente.

## 7. Criterios de promoción

Una característica puede entrar al catálogo estable si su definición es reproducible, su cálculo no filtra futuro, su entrada está versionada y sus resultados resisten pruebas de sensibilidad.

Una configuración puede considerarse replicada si fue definida en descubrimiento y mantiene su evidencia en una ventana cronológica posterior, con controles y soporte suficientes.

Una caracterización solo puede alimentar el predictor si su vector prospectivo está disponible antes del objetivo y añade valor incremental fuera de muestra. Si no supera el baseline, se conserva como descriptiva, no se fuerza a predictor.

## 8. Primer trabajo autorizado: auditoría E0

No añadir nuevos indicadores todavía.

Prioridad inmediata:
1. conciliar las fases 113–119 con sus runners y reportes reales;
2. comprobar que los reportes usan el mismo snapshot canónico y corte;
3. verificar tamaños de muestra y ventanas efectivas;
4. inspeccionar controles nulos y ajustes por multiplicidad;
5. confirmar que los componentes visuales consumen los outputs versionados;
6. identificar qué fases se solapan y pueden consolidarse;
7. producir una matriz de brechas y seleccionar el primer experimento de integración.

### Hallazgo inicial ya observado

El output público `zone-joint-positional-interactions.json` cubre solo los concursos 36998–37017 (20 sorteos), con 999 desplazamientos circulares. En esa ventana no reporta patrones significativos entre los 26 subconjuntos evaluados. Es un diagnóstico corto, no una conclusión de historia completa.

El manifiesto de refresco del corte 37018 enumera 45 reportes, incluidos los reportes de dependencia conjunta y su validación temporal. Sin embargo, el inventario de fases no adjunta todavía evidencia de motor, salida, binding ni paridad para las fases 117–119. Esa discrepancia es parte de E0: localizar y revisar los reportes completos antes de interpretar sus resultados.

## 9. Definición de éxito de la primera iteración

E0 termina cuando exista una matriz verificable de los módulos actuales con:
- estado real de ejecución;
- procedencia de datos;
- corte y hash;
- resultados y limitaciones;
- redundancias;
- dependencias entre módulos;
- brechas de integración;
- recomendación justificada de qué combinar, mantener separado o retirar.

El entregable no será otro indicador ni una predicción. Será el mapa técnico y empírico que permita escribir una receta sin duplicar trabajo ni confundir descripción con predicción.
