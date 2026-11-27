# Pruebas de casos del BFF

- `input-mapping.test.ts`: validación de oferta/URL/ID, proyección sin propietario,
  respuestas inválidas, cero y proveedor ausente.
- `http.test.ts`: ejecuta GraphQL con gateways dobles; comprueba operaciones,
  identidad derivada del JWT, entradas inválidas, ausencia de análisis y errores saneados.
- `grpc.test.ts`: usa transporte gRPC real contra un servidor doble identificado;
  verifica metadata, descriptor, respuesta cero/LOW, ausencia, errores y deadline.
- `history.test.ts`: valida páginas, proyección y cursores; comprueba `ListCases`
  sobre gRPC con servidor doble y `cases` sobre HTTP/GraphQL con gateway doble.
  Verifica identidad JWT, rechazo de propietario arbitrario y destino indisponible.

Los callbacks reciben fixtures y verifican resultados con Jest. Los dobles están
exclusivamente en tests/support. Ejecutar npm run validate o el target Docker
validation. El recorrido contra analysis/PostgreSQL está separado en tests/integration.
