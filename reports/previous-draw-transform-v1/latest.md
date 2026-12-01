# TRIS — Transformación del sorteo anterior V1

- Fórmula: `predicción[p] = (dígito_anterior[p] + 1) mod 10`.

- Histórico disponible: 11033–37021.
- Transiciones: 25988.
- Aciertos posicionales: 12926/129940 (9.948%).
- Promedio de aciertos por sorteo: 0.4974/5.
- Distribución 0,1,2,3,4,5 aciertos: 15363, 8573, 1811, 233, 8, 0.
- Coincidencias exactas: 0.

## Primera transición disponible

- Entrada sorteo 11033: 24243
- Propuesta sorteo 11034: 35354
- Oficial sorteo 11034: 28582
- Aciertos: 0/5

## Aciertos por posición

| Posición | Aciertos | Tasa |
|---|---:|---:|
| R1 | 2592 | 9.974% |
| R2 | 2581 | 9.932% |
| R3 | 2544 | 9.789% |
| R4 | 2649 | 10.193% |
| R5 | 2560 | 9.851% |

## Interpretación

Esta es una línea base fija, deliberadamente simple y sin ajuste a los resultados. La referencia de dígitos independientes uniformes es 10% por posición y 0.5 aciertos por sorteo. El resultado observado está muy cerca de esa referencia; no hay evidencia aquí de ventaja predictiva.

El CSV canónico comienza en el concurso 11033. Por tanto, no contiene el sorteo 1 de la serie histórica y no permite reconstruir literalmente el sorteo 2 original. Se evaluó la primera transición disponible (11033→11034) y todas las siguientes hasta 37020→37021.

Cada predicción se calculó exclusivamente con los cinco dígitos del sorteo inmediatamente anterior. El resultado oficial del sorteo objetivo se utilizó únicamente para medir aciertos.
