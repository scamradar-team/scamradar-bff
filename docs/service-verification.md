# Verificación de servicios · SR-T014

## Versiones de proveedores

La comprobación usa copias git archive, sin modificar proveedores:

| Proveedor | Revisión |
| --- | --- |
| analysis | ada5c7998820ee6b52ef4286db36d048346e4294 |
| reports | 44c31c40249c9355bcd2179d2eb8e955ae851b69 |
| investigator | 968da34 (PR #5 integrado) |

El BFF consume los descriptores Cases v1 y reports incluidos en contracts/grpc.

## Reproducción con Docker

Crear carpetas temporales analysis, reports, investigator y control bajo
/tmp/scamradar-sr014. Extraer las revisiones anteriores en las tres primeras:

```bash
git -C ../scamradar-analysis archive ada5c79 | tar -x -C /tmp/scamradar-sr014/analysis
git -C ../scamradar-reports archive 44c31c4 | tar -x -C /tmp/scamradar-sr014/reports
git -C ../scamradar-investigator archive 968da34 | tar -x -C /tmp/scamradar-sr014/investigator
```

Preparar verification.env con permisos 0600 y valores independientes aleatorios:
TEST_DATABASE_PASSWORD, TEST_INTERNAL_TOKEN y TEST_JWT_SECRET (al menos 32 bytes).
ANALYSIS_BUILD_CONTEXT, REPORTS_BUILD_CONTEXT e INVESTIGATOR_BUILD_CONTEXT apuntan
al directorio temporal de cada proveedor. REPORTS_TEST_DOCKERFILE apunta a la ruta
absoluta de tests/integration/Reports.Dockerfile del BFF. TEST_CONTROL_PATH apunta
a la carpeta temporal control, escribible por checks y legible por investigador.
No imprimir ni versionar credenciales.

```bash
docker compose --env-file /tmp/scamradar-sr014/verification.env -p scamradar-sr014-real -f compose.services-test.yaml up --build --abort-on-container-exit --exit-code-from checks
docker compose --env-file /tmp/scamradar-sr014/verification.env -p scamradar-sr014-real -f compose.services-test.yaml down
```

La red es interna y no publica puertos. Dos PostgreSQL independientes usan tmpfs;
las migraciones de Alembic y EF Core se aplican desde cero. El investigador y las
herramientas MCP consultan los proveedores reales. Solamente PolicyProvider es
un doble explícito del modelo; no requiere clave externa ni consume cuota.
Los archivos de control permiten pausar/fallar ese doble y se retiran al terminar.
RabbitMQ permite la conectividad del entorno; esta prueba no acredita consumidores
ni notificaciones de tracking.

## Resultados del 25 de noviembre de 2026

La construcción Docker compila TypeScript y valida el esquema. Las 254 pruebas
unitarias/de contrato pasaron: líneas 97,14 %, ramas 95,59 %, funciones 95,04 % y
sentencias 95,92 %. Toda la lógica propia de src/ y scripts/ participa en cobertura.
Los dobles unitarios prueban respuestas incorrectas, límites UTF-8, permisos,
propagación de identidad, cancelación y traducción de errores.

La suite test:services-real aprobó cinco comprobaciones con procesos y bases reales:

1. GraphQL crea un caso y recupera reglas/evidencias persistidas.
2. Consulta antecedentes vacíos y distingue un dominio inválido de ausencia.
3. REST acepta el trabajo; el agente usa MCP HTTP, guarda el informe por gRPC y
   GraphQL recupera RUNNING/COMPLETED. Reenviar la clave conserva informe y fechas.
4. Otro usuario no puede leer el trabajo ni investigar un caso ajeno; un ID inexistente
   conserva NOT_FOUND.
5. El fallo controlado del modelo queda FAILED/PROVIDER_UNAVAILABLE, sin informe;
   el análisis sigue disponible. Reintentar completa el mismo trabajo en intento 2
   y repetir esa clave devuelve el mismo informe.

El proveedor externo no fue invocado. No se confunden estas comprobaciones con
verificación de cuota/modelo real ni con validación de todas las pantallas.

## Smoke mínimo en kind

La guía está en deploy/smoke/README.md. Usa namespace y kubeconfig temporales,
BFF/analysis/reports y dos PostgreSQL temporales, más un Job con la suite test:cases-real. La investigación
completa y las consultas GraphQL de antecedentes se verifican mediante Compose.

Tras construir el entorno anterior, etiquetar sus imágenes:

```bash
docker tag scamradar-sr014-real-bff:latest scamradar-bff:sr-t014-smoke
docker tag scamradar-sr014-real-analysis:latest scamradar-analysis:sr-t014-smoke
docker tag scamradar-sr014-real-checks:latest scamradar-bff-checks:sr-t014-smoke
docker tag scamradar-sr014-real-reports:latest scamradar-reports:sr-t014-smoke
```

Exportar solo la plataforma del equipo antes de importar en kind. El Job usa
NODE_OPTIONS=--max-old-space-size=768 y límite de 1 GiB; esos valores evitan los
fallos de importación de plataformas y de heap registrados en la primera ejecución.
La base del smoke es descartable y no representa persistencia permanente.

## Resultado del smoke actualizado

El 25 de noviembre de 2026, kind v0.33.0 con Kubernetes v1.37.0 aprobó las seis
pruebas de test:cases-real. BFF quedó 1/1 Ready; análisis y reportes, 2/2 Ready
cada uno con su PostgreSQL temporal. El Job finalizó correctamente en 3,81 s.

El primer intento usó el manifiesto mínimo anterior, sin reports: el caso con
URL produjo SERVICE_UNAVAILABLE porque análisis consulta antecedentes por dominio.
Se añadió reports real y su base en deploy/smoke/reports.yaml y se configuró el
destino en analysis.yaml. Se repitió la misma suite, sin reducir sus aserciones.
No se accedió a URLs de ofertas ni se implementó moderación o seguimiento.

Después se retiraron el clúster aislado, los contenedores Compose y las claves
temporales. No se publicaron servicios internos ni se alteraron otros clústeres.
