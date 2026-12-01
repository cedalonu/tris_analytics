# Caracterizador TRIS — checkpoint E0-01

**Fecha de revisión:** 2026-11-30.  
**Rama revisada:** `research-core-v1`.  
**HEAD al registrar la receta:** `8fbc1fd90ec1c2ebed6fbae27eebdf296ec8902b`.  
**HEAD de `main` verificado sin cambios:** `e3b4ab2f196222966a96ef0804fcb2dd15c8219b`.  
**Dataset canónico:** corte 37018; 25,986 filas; SHA-256 `4e110371f3aaedb563d8bd36de19009afa11dc40565e440ece25856440456134`.

## 1. Resultado del inventario general

El último `public/research-data/research-phase-audit.json` registra 82 expedientes documentales y 24 rutas visuales localizadas. El estado automático informado es 0 plenamente verificados, 4 parcialmente verificados y 78 sin verificar.

**Interpretación correcta:** “sin verificar” significa que el inventario no tiene evidencia registrada para cerrar la cadena motor → entrada → salida → visualización → binding → paridad. No demuestra que el motor no exista o que nunca se haya ejecutado. El propio auditor solo incorpora evidencia especial para las fases 0, 1, 3 y 4.

## 2. Fases 117–119

| Fase | Código/documentación | Salida reciente localizada | Estado de evidencia |
|---|---|---|---|
| 117. Interacción conjunta posicional | Doc, runner, motor, test y componente localizados | JSON público de diagnóstico | Parcial: solo ventana corta publicada |
| 118. Dependencia conjunta de dígitos | Doc, runner, motor, test y componente localizados | No aparece `reports/joint-digit-dependence/latest.json` en el manifiesto reciente | No verificable con la publicación actual |
| 119. Validación temporal de dependencias | Doc, runner, motor, test y componente localizados | El manifiesto reciente enumera `reports/joint-digit-dependence-validation/latest.json` (22,521 bytes) | Existe referencia de artefacto; contenido y paridad aún por revisar |

### Fase 117 — resultado que sí puede afirmarse

El archivo `public/research-data/zone-joint-positional-interactions.json` registra:
- snapshot SHA-256 coincidente con el dataset canónico;
- objetivos 36998–37017: 20 sorteos;
- 999 desplazamientos circulares;
- 26 patrones evaluados;
- 0 patrones significativos tras FDR;
- 0 patrones por encima del control.

Este resultado no demuestra ausencia de dependencia en toda la historia. Es una ventana de 20 sorteos y debe conservarse como diagnóstico exploratorio, no como conclusión general ni como señal predictiva.

### Fases 118–119 — brecha de publicación

El manifiesto `public/research-data/research-refresh.json` enumera 45 reportes. Entre ellos aparece el JSON de fase 119, pero no el JSON independiente de fase 118. El contenido de los reportes bajo `reports/**` no está publicado como archivo versionado de `public/research-data`.

El `ResearchDashboard.tsx`:
- importa y clasifica los métodos de las fases 117, 118 y 119;
- contiene las tres vistas y las monta según la selección activa;
- depende del mecanismo de importación manual de `latest.json` para esos reportes. Si el informe no se importa, la vista indica que sigue pendiente.

Por tanto, la existencia y montaje en código de las vistas están confirmados por inspección estática, pero la carga automática, el binding con un artefacto reciente y la paridad numérica no están demostrados.

## 3. CI y alcance de lo que valida

El workflow `TRIS research validation` run `46510472295` terminó `success`. Su definición incluye TypeScript, build, auditoría canónica INA, pruebas de investigación y otros benchmarks. No ejecuta los runners específicos de fases 117, 118 y 119. Por tanto, su éxito no certifica esas tres fases.

El commit `8fbc1fd` añade la especificación metodológica del caracterizador. El despliegue de la vista previa se dispara por el push; su resultado se debe registrar aparte cuando termine.

## 4. Brechas priorizadas

1. **P0 — Reproducir fase 118:** ejecutar el runner con ventanas explícitas, parámetros congelados y snapshot canónico; conservar JSON/Markdown, stdout, commit y hash.
2. **P0 — Inspeccionar fase 119:** recuperar el JSON real del artefacto listado, verificar rangos, tamaños, soporte, permutaciones, FDR y estados de replicación; no inferir resultados desde el tamaño del archivo.
3. **P1 — Ampliar fase 117:** producir una evaluación cronológica sustancial, no solo los últimos 20 sorteos; conservar la salida de 20 sorteos como diagnóstico separado.
4. **P1 — Automatizar publicación:** llevar los JSON validados a `public/research-data` con corte, hash, método, parámetros, run y estado.
5. **P1 — Cerrar cadena de evidencia:** registrar para cada fase ejecución, entrada, salida, visualización, binding y paridad; actualizar el auditor para reconocer evidencia granular sin convertir “archivo localizado” en “verificado”.
6. **P2 — Consolidar redundancias:** después de tener resultados comparables, decidir qué módulos son dimensiones diferentes y cuáles duplican información.

## 5. Decisión E0-01

**No añadir nuevas características ni combinar aún los resultados de 117–119 en un score.**

La prioridad es obtener resultados comparables y reproducibles para las fases ya existentes. La primera síntesis del caracterizador se construirá solo después de verificar los artefactos, su procedencia temporal y su aporte no redundante.

## 6. Referencias internas

- `docs/research/characterizer-recipe-v1.md`
- `docs/TRIS-PHASE-CATALOG-AUDIT-01.md`
- `docs/TRIS-ICT-DASHBOARD.md`
- `docs/TRIS-IDA-METRIC-01.md`
- `docs/research/phase-117-joint-positional-interactions.md`
- `docs/research/phase-118-joint-digit-dependence.md`
- `docs/research/phase-119-joint-digit-dependence-validation.md`
