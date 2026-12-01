# Fase 120 — Auditoría integrada de estructura posicional y regímenes

## Propósito
Extender la auditoría de 20,000 sorteos con tres pruebas descriptivas/temporales independientes:
1. Comparación cronológica de regímenes, episodios y perfiles posicionales.
2. Detección past-only de cambios de distribución por posición.
3. Replicación temporal de dependencias categóricas entre posiciones, descubiertas en los primeros 10,000 sorteos y evaluadas en los 10,000 posteriores.

## Protocolo congelado
- Fuente: `data/canonical/Tris.csv`; el workflow comprueba el SHA-256 contra el manifiesto.
- Ventana global: concursos 17019–37018.
- Ventana de descubrimiento: 17019–27018.
- Ventana de validación posterior no solapada: 27019–37018.
- Regímenes: clasificador histórico past-only, parámetros existentes; mínimo de soporte 30.
- Puntos de cambio: referencia 25, reciente 25, umbral Jensen-Shannon 0.20.
- Dependencia conjunta: 999 permutaciones, semilla fija 1202026; 26 subconjuntos posicionales, corrección FDR separada por ventana.
- Sin búsqueda de umbrales, sin ajuste a resultados y sin cambios al motor de pronóstico.

## Interpretación
Las etiquetas y puntos de cambio son descripciones retrospectivas calculadas sin incorporar el resultado objetivo a su propia clasificación. La validación de dependencia exige replicación estadística en ambas ventanas según el protocolo de fase 119; no equivale a predicción. Las permutaciones independientes conservan marginales pero destruyen autocorrelación temporal, limitación que debe acompañar cualquier interpretación. Los resultados de esta fase no se usarán para alterar el ensayo prospectivo congelado.
