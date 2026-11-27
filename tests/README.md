# Pruebas del contrato y autenticación

Ejecutar `npm run validate` con Node.js 24 o construir el target `validation`
del Dockerfile. No se requieren servicios ni credenciales.

- `schema.test.cjs`: valida SDL y composición determinista; prueba directorios
  vacíos, sintaxis inválida, tipos inexistentes y uso inválido de tipos. `fixture(files)`
  crea fragmentos temporales por nombre/contenido y retorna su directorio; el
  teardown elimina únicamente esos directorios. Comprueba política por operación,
  correspondencia documental, ausencia de identidad cliente en entradas, proyección
  pública de reportes y rechazo de campos/decisiones no permitidos. Ejecuta además
  la entrada CLI y compara el artefacto generado, incluidas las directivas.
- `examples.test.cjs`: carga operaciones y JSON de `contracts/examples`, exige
  cobertura de cada campo raíz, valida documentos y coerción de variables con
  `graphql`; ejecuta selecciones con respuestas fijas para comprobar forma,
  nullability y enums. Incluye entradas inválidas, respuestas incorrectas y errores.

Las pruebas anteriores validan el contrato declarativo. `auth/` prueba además
el servidor ejecutable: JWT, cuotas, autorización, entrada y errores por HTTP,
y transporte gRPC real contra un doble explícito. `support/` contiene fixtures
y servidor doble; `contracts/grpc/` contiene el descriptor del proveedor. Cada carpeta documenta
archivos, funciones y límites de evidencia.

Estas pruebas no requieren servicios externos ni secretos reales. No acreditan integración
con analysis, PostgreSQL, RabbitMQ o proveedor de investigaciones. Las pruebas de casos con dobles están en `cases/`; la integración real se verifica aparte.

`integration/accounts-real.int-spec.ts` es una suite separada: sí consume analysis
y PostgreSQL reales con datos y credenciales temporales. Se ejecuta con
`npm run test:accounts-real` dentro de `compose.accounts-test.yaml`; no se mezcla
su evidencia con las pruebas unitarias. Ver `docs/accounts-verification.md`.

Se exige al menos 60 % en cada métrica para todos los scripts y archivos de src,
incluida la entrada del servidor. El esquema declarativo y la documentación no se cuentan
como código para elevar el porcentaje. No se excluye lógica propia del cálculo.

`integration/cases-real.int-spec.ts` se ejecuta con `npm run test:cases-real`
y `compose.cases-test.yaml`: creación, consulta y aislamiento privados con
analysis/PostgreSQL reales. Ver `docs/cases.md`.

services/ cubre la coordinación de antecedentes e investigación con dobles
identificados. test:services-real es una suite separada con procesos y bases
reales; compose.services-test.yaml prepara su entorno. Ver docs/service-verification.md.

tracking/ prueba el adaptador AMQP de seguimiento con un broker simulado identificado.
test:tracking-real es una suite separada contra RabbitMQ y tracking reales. Ver docs/tracking.md.
