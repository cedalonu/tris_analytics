# TRIS V2 — hoja de ruta de optimización integral

**Rama:** research-core-v1  
**Estado:** diseño experimental; no modifica las propuestas vigentes de V1.  
**Objetivo:** medir qué componentes aportan información incremental y construir propuestas diversas, reproducibles y auditables.

## 1. Principio de diseño

V2 no debe seguir una sola dirección (caliente/frío, corto/largo plazo, concentración/dispersion). Debe combinar señales independientes solo cuando su contribución incremental sobreviva a una comparación pareada y controles contra azar.

Los 14 pools se conservan con sus identificadores actuales. El acuerdo es parcial: un dígito puede recibir soporte de una fracción de los pools; no se exige unanimidad. Los votos se evalúan por posición y tamaño interno de pool. El quórum es una condición de soporte, no una afirmación de probabilidad.

## 2. Capas y experimentos aislados

### A. Consenso de pools
- Conteo de votos de 0 a 14 y ranking parcial.
- Quórums exploratorios 2, 4, 7 y 10.
- Soporte ponderado por fiabilidad histórica del pool, calculada solo con resultados anteriores al concurso objetivo.
- Leave-one-pool-out para medir cuánto cambia el rendimiento al retirar cada pool.
- Reportar tanto contribución marginal como redundancia/solapamiento; un pool puede ser útil en conjunto aunque su rendimiento aislado sea bajo.
- No usar poolSize=10 para probar consenso si todos los pools contienen los diez dígitos: ese caso degenera en empate de votos.

### B. Contorno Z
Separar y comparar:
1. nivel normalizado dentro de pool × posición;
2. magnitud de movimiento;
3. dirección firmada;
4. persistencia de dirección;
5. nivel + movimiento y pool + Z.

No comparar colores brutos entre pools. No asumir que más movimiento es mejor: una oscilación puede producir magnitud alta sin persistencia. Usar controles nulos, denominadores, intervalos y robustez por ventana.

### C. Contorno F — siguiente experimento independiente
Calcular frecuencia por dígito × posición en ventanas 10, 20, 50, 100 y todo el historial disponible antes del objetivo:
- nivel reciente y desviación frente al nivel de referencia;
- calentamiento/enfriamiento como dirección descriptiva, no regla determinista;
- persistencia entre ventanas;
- aceleración o reversión solo si se define previamente y se evalúa por separado.

Comparar F-only, Z-only, Z+F y pools+Z+F. Evitar contar dos veces información altamente correlacionada. Todas las ventanas deben ser estrictamente pasadas; ningún resultado del sorteo objetivo puede entrar en sus propios predictores.

### D. Equilibrio y contexto
Mantener equilibrio como componente independiente (estabilidad, convergencia y sesgo). Probarlo solo y en combinaciones. Los clasificadores de régimen/contexto solo pueden usar información disponible antes del concurso.

### E. Mezcla adaptativa
- Aprender pesos solo de concursos ya resueltos.
- Usar regularización/shrinkage, límite máximo por componente y piso de exploración.
- Si no existe historial prospectivo suficiente, mostrar pesos neutrales y no fingir aprendizaje.
- No permitir que una ventana corta domine por azar.

### F. Portafolio de propuestas
No entregar diez variantes casi idénticas. Construir propuestas con objetivos explícitos:
- consenso de mayor soporte;
- concentración controlada;
- alternativa de soporte medio;
- alternativa de baja coincidencia/diversificación;
- mezcla equilibrada de señales.

Medir diversidad, solapamiento, cobertura de dígitos y aciertos por posición. La diversidad no debe premiarse si reduce rendimiento sin aportar cobertura útil.

## 3. Protocolo de validación

1. Validación técnica: tipos, pruebas unitarias, compilación, integridad de CSV y trazabilidad.
2. Walk-forward histórico: entrenar con el pasado y evaluar en el siguiente concurso; conservar hash del CSV, commit, parámetros y corte temporal.
3. Ablation: comparar cada señal sola, baseline de pools, combinaciones y retiro individual de componentes.
4. Inferencia pareada agrupada por concurso; no tratar presupuestos anidados, posiciones ni variantes correlacionadas como observaciones independientes.
5. Control de comparaciones múltiples (Holm u otro método predefinido).
6. Robustez por posición, tamaño de pool, presupuesto y bloques temporales.
7. Ledger prospectivo congelado: registrar propuesta, hora, configuración, hash y versión antes del sorteo. Resolver automáticamente contra el concurso exacto.
8. Promoción solo tras superar el gate de IDA y confirmación prospectiva especificados en TRIS-IDA-METRIC-01.

## 4. IDA y baseline

El baseline primario es el consenso parcial de los 14 pools con idéntico tamaño de pool, presupuesto, posición y oportunidad. La referencia uniforme se conserva como control secundario.

Publicar siempre: aciertos/oportunidades, tasa, IDA, lift en puntos porcentuales, cobertura, intervalos, concursos únicos, cortes, hash de fuente, commit, desglose por posición/configuración y advertencias. No usar una suma de oportunidades repetidas entre presupuestos como si fueran observaciones independientes.

## 5. Reglas de migración

- V1 sigue intacta y experimental hasta concluir las pruebas.
- V2 inicia como experimental; el código nuevo no reemplaza automáticamente el dashboard ni el generador actual.
- Un componente se conserva si aporta mejora incremental reproducible o diversidad/cobertura útil demostrable; se elimina o recalibra si solo añade complejidad.
- No elegir un ganador por un único renglón o por el mejor resultado retrospectivo.
- Si la evidencia es insuficiente, mantener V1 y continuar el ledger; no forzar migración.

## 6. Estado de implementación

- Implementado en rama experimental: ranking por votos parciales, quórums, ablations independientes de Z/equilibrio, leave-one-pool-out y benchmark walk-forward.
- En ejecución/revisión: benchmark integral de consenso parcial y Contorno Z/equilibrio.
- Pendiente de implementación y validación: Contorno F multiventana, pesos prospectivos por pool y ledger prospectivo congelado conectado al dashboard.
- No se declara ninguna mejora de rendimiento V2 hasta revisar los informes y su inferencia.
