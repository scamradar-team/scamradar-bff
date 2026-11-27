# Verificación de historial y reportes

Esta suite integra el runtime del BFF con Analysis y Reports reales. Analysis usa una base
PostgreSQL efímera para cuentas y casos; Reports usa otra PostgreSQL efímera. RabbitMQ usa un volumen exclusivo de la prueba, eliminado al finalizar, y es necesario para el servicio de reportes. La red de Compose es interna y no declara
puertos publicados. Las pruebas no reemplazan transportes ni crean dobles.

`openReportEventSink()` prepara una cola durable de prueba enlazada a
`report.validated.v1` y lee el evento real publicado al validar un reporte.
Sin una cola enlazada, la publicación obligatoria de Reports se devuelve como
no entregada y la operación informa indisponibilidad. La suite comprueba entrega
al broker; no ejecuta el consumidor de Tracking. La cola se elimina al cerrar la suite.

## Preparación

Se requiere Docker Compose y un archivo de entorno temporal entregado por quien coordina la
ejecución. No guardar ese archivo en el repositorio ni imprimir sus valores. Debe definir:

- `ANALYSIS_BUILD_CONTEXT` y `REPORTS_BUILD_CONTEXT` con los repositorios de servicios reales.
- `REPORTS_TEST_DOCKERFILE` con el Dockerfile del servicio Reports.
- `TEST_DATABASE_PASSWORD` y `TEST_REPORTS_DATABASE_PASSWORD` diferentes.
- `TEST_INTERNAL_TOKEN`, `TEST_JWT_SECRET` y `TEST_ADMIN_PASSWORD` temporales.

El compose construye el BFF runtime y el destino `validation` para la suite. El servicio
`admin-fixture` monta `tests/integration/admin-fixture.py` en la imagen real de Analysis.
Después de que Analysis aplique sus migraciones y esté disponible por gRPC, ese script usa el
ORM del servicio para crear o restablecer `admin-verification@example.test` con rol ADMIN y
contraseña temporal. Solo entonces la suite inicia sesión mediante GraphQL. El guard del BFF
consulta la cuenta real por gRPC, así que un JWT firmado con un rol ADMIN no bastaría. La
semilla no agrega rutas, lógica ni credenciales al servicio de Analysis.

## Ejecución

Desde la raíz `scamradar-bff`, sustituir `<archivo-entorno-temporal>` por la ruta protegida
del archivo de ejecución, sin copiar su contenido:

```sh
docker compose --env-file <archivo-entorno-temporal> -f compose.history-reports-test.yaml \
  up -d --build --wait analysis-database reports-database rabbitmq reports analysis bff
docker compose --env-file <archivo-entorno-temporal> -f compose.history-reports-test.yaml \
  run --rm admin-fixture
docker compose --env-file <archivo-entorno-temporal> -f compose.history-reports-test.yaml \
  run --rm --no-deps checks
```

El fixture termina con código cero; por eso se ejecuta después del arranque del stack y antes
de `checks`. No combinarlo con `up --abort-on-container-exit`, porque ese modo puede parar los
servicios al terminar la semilla. Al finalizar, detener y eliminar el proyecto Compose con `down --volumes` para borrar las bases efímeras y el volumen
del broker. Mantener el mismo nombre de proyecto y archivo de entorno durante todo el recorrido.

## Cobertura

`history-reports-real.int-spec.ts` comprueba registro real de dos usuarios, lectura del
historial de casos propio con paginación, rechazo de cursor manipulado o de otra identidad,
exclusión de casos ajenos y lista vacía para ADMIN. Para reportes cubre creación persistida,
lectura del propietario y denegación a otra cuenta, denegación de moderación a USER,
paginación de pendientes y revisión ADMIN con motivo, rechazo de motivo inválido y conflicto
por versión obsoleta. `history-reports-helpers.ts` implementa solicitudes GraphQL, registro y
espera limitada; `admin-fixture.py` realiza únicamente la semilla temporal descrita arriba.

## Resultado comprobado

El 27 de noviembre de 2026 se aprobaron las tres pruebas integrales desde bases
vacías: historial privado, creación/lectura privada y moderación administrativa.
La revisión confirmó el evento `ReportValidated` en RabbitMQ y conservó el conflicto
de una versión obsoleta. El recorrido usa HTTP/GraphQL, gRPC, JWT, servicios y
PostgreSQL reales; la cuenta ADMIN y la cola receptora son fixtures de prueba.

La imagen `validation` compiló el BFF, validó el esquema y los ejemplos, y aprobó
344 pruebas en 24 suites, con 96,65 % de cobertura de líneas. La suite independiente
de Analysis aprobó 97 pruebas sobre PostgreSQL, incluida la nueva paginación gRPC,
con 93,90 % de cobertura. El descriptor `cases.proto` del BFF coincide exactamente
con la extensión del proveedor en `feat/private-case-history`; Reports se construyó
sin modificar su código. Los recursos de prueba se eliminan con `down --volumes`.
