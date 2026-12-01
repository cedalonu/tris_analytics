# Experimento R3 · selector por motores de incrementos · V1

## Alcance

Este experimento modifica exclusivamente la selección de los cinco candidatos de R3. R1, R2, R4 y R5 permanecen sin cambios. La versión V3 vigente se conserva como referencia y no se sobrescribe.

## Hipótesis

La mezcla V3 de R3 (Consenso + Equilibrio) puede conservarse como señal secundaria, mientras un generador determinista de series de incrementos base 10 realiza la selección primaria de los cinco dígitos.

## Generador

1. A partir de la historia R3, calcular incrementos circulares consecutivos: (actual - anterior + 10) mod 10.
2. Aplicar cuatro extrapoladores polinómicos a la serie de incrementos: M0, M1, M2 y M3 (grados 0, 1, 2 y 3).
3. Cada motor produce un incremento siguiente y un ranking circular de los diez incrementos posibles, ordenado por distancia circular al pronóstico.
4. Convertir cada incremento candidato a dígito final con (último R3 + incremento) mod 10.
5. Agregar los cuatro rankings de motor por puntuación Borda normalizada. Agregar por separado los rankings de Consenso y Equilibrio con el mismo peso entre ambos.
6. Puntuación final experimental: 70% ranking de motores + 30% ranking Consenso/Equilibrio. Desempate por dígito ascendente.
7. Seleccionar los primeros cinco dígitos; por construcción son cinco valores distintos. El cero se conserva.

Los pesos 70/30 son una hipótesis inicial fija, no un parámetro optimizado con los mismos sorteos que se reportan.

## Comparador

La referencia es la selección V3 R3 actual: ranking Borda de Consenso + Equilibrio, cinco candidatos. Ambas propuestas se reconstruyen para los mismos concursos objetivo, con el mismo historial disponible antes de cada objetivo.

## Métricas

- Aciertos R3 de la propuesta de motores, sobre los últimos 20 sorteos elegibles.
- Aciertos R3 de la referencia V3, sobre exactamente los mismos sorteos.
- Diferencia pareada sorteo por sorteo.
- Listas de cinco candidatos y dígito ganador para auditoría.

La ventana de 20 sorteos es exploratoria. No basta para aprobar una nueva versión. Para la evaluación formal deben usarse el perfil oficial CP@5 y el protocolo de comparación del documento docs/tris-performance-standard.md, además de una fase prospectiva congelada.

## Estado

Experimental · revisión R3 · no sustituye V3. No se afirma mejora antes de ejecutar y revisar la comparación sobre la fuente canónica.
