# Verificación de servicios · SR-T014

## Fuentes reproducibles

La comprobación usa copias temporales, obtenidas con git archive, sin cambiar
archivos ni ramas de proveedores:

| Proveedor | Revisión |
| --- | --- |
| analysis | 7853e52c0a08b7592ba3dfb2eedfe096cede2f90 |
| reports | 7449a90108840960ee13595d548aea77ad6c17ae |
| investigator, rama feat/agent-investigation-report | d6b83ca3f4924696bc3676fec63ea7f6e65bcce8 |

En una carpeta temporal /tmp/scamradar-check crear analysis, reports e investigator:

```bash
mkdir -p /tmp/scamradar-check/analysis /tmp/scamradar-check/reports /tmp/scamradar-check/investigator
git -C ../scamradar-analysis archive 7853e52 | tar -x -C /tmp/scamradar-check/analysis
git -C ../scamradar-reports archive 7449a90 | tar -x -C /tmp/scamradar-check/reports
git -C ../scamradar-investigator archive d6b83ca | tar -x -C /tmp/scamradar-check/investigator
```

Crear verification.env con permisos privados. Definir ANALYSIS_BUILD_CONTEXT,
REPORTS_BUILD_CONTEXT e INVESTIGATOR_BUILD_CONTEXT con esas carpetas absolutas,
REPORTS_TEST_DOCKERFILE con la ruta absoluta de tests/integration/Reports.Dockerfile
del BFF, TEST_DATABASE_PASSWORD, TEST_INTERNAL_TOKEN y TEST_JWT_SECRET con valores
aleatorios independientes de al menos 32 bytes. No imprimirlos ni versionarlos.

```bash
docker compose --env-file /tmp/scamradar-check/verification.env -p scamradar-sr014-real -f compose.services-test.yaml up --build --abort-on-container-exit --exit-code-from checks
docker compose --env-file /tmp/scamradar-check/verification.env -p scamradar-sr014-real -f compose.services-test.yaml down
```

La red es interna y no publica puertos. Dos bases PostgreSQL 16 independientes
usan tmpfs y migraciones reales desde cero. Reports.Dockerfile compila el servicio
externo y un bundle EF 8.0.8 sin modificar su código. La configuración requerida
para generar el bundle utiliza un valor aleatorio de compilación sin servidor;
la migración de ejecución recibe solo la credencial temporal de su base.
No se inyectan cuentas, reportes ni informes productivos.

## Evidencia y límites

Las pruebas unitarias usan dobles identificados de gRPC/fetch: comprueban contrato,
identidad, cursor, entrada inválida, códigos de error, conflictos, cancelación,
respuesta excesiva y análisis independiente. No prueban persistencia de investigaciones.

La suite separada test:services-real contiene cinco comprobaciones contra procesos
reales: crear/leer caso y evidencias en PostgreSQL; consulta de antecedentes vacíos;
error real de dominio inválido; REST 503 por persistencia pendiente y posterior
lectura del análisis; indisponibilidad explícita de la lectura de investigaciones.
El 503 esperado demuestra transporte y fallo controlado, no investigación completada
ni un fallo del modelo después de aceptar el trabajo.

El 19 de noviembre de 2026 la validación Docker compiló y aprobó 233 pruebas
unitarias/de contrato, con 97,17 % de líneas, 95,76 % de ramas y 94,73 % de
funciones. No se excluyó lógica propia. La suite real de Docker aprobó las cinco comprobaciones.
El smoke kind v0.33.0, nodo Kubernetes v1.37.0, aprobó las seis pruebas de casos:
registro, creación, resultado persistido, lectura repetida, aislamiento entre dos
usuarios, cero/LOW, entrada inválida y JWT inválido. BFF y analysis quedaron Ready;
ninguna base o servicio se expuso públicamente.

Bloqueos del entorno resueltos durante el primer smoke:

- La importación de imágenes con manifiestos de plataformas no descargadas falló
  con content digest not found. Se exportó linux/arm64 con docker save y se cargó
  el archivo con kind load image-archive.
- El Job inicial con 512 MiB agotó el heap de Node antes de ejecutar los tests.
  Se asignó 1 GiB y NODE_OPTIONS=--max-old-space-size=768; la repetición terminó
  correctamente en 20 segundos. No se relajaron guardas ni aserciones.

No se declara entrega completa mientras falte persistencia/lectura real de
investigaciones, según service-contract-gaps.md.

## Imágenes para el smoke mínimo

Después de la construcción anterior:

```bash
docker tag scamradar-sr014-real-bff:latest scamradar-bff:sr-t014-smoke
docker tag scamradar-sr014-real-analysis:latest scamradar-analysis:sr-t014-smoke
docker tag scamradar-sr014-real-checks:latest scamradar-bff-checks:sr-t014-smoke
```

Continuar en deploy/smoke/README.md. Sus manifiestos comprueban BFF/cuentas/casos;
reportes y REST se comprueban por separado con Compose. No equivalen al despliegue
integral ni incluyen persistencia permanente. Retirar clúster, contenedores y
credenciales temporales al terminar; no modificar otros entornos Docker.
