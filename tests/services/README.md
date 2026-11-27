# Pruebas de coordinación

- `config-pagination.test.ts`: configuración incompleta/TLS, límites de página y
  cursor firmado vinculado a cuenta/dominio, incluida manipulación.
- `reports.test.ts`: descriptor real y transporte gRPC contra un doble explícito;
  proyección mínima, estado pendiente, paginación en origen, identidad, errores y deadline.
- `report-workflow.test.ts`: altas, lectura, moderación con control de versión,
  paginación administrativa, permisos, identidad en metadata, validación de entrada,
  respuestas incompatibles y errores gRPC saneados.
- `investigator.test.ts`: transporte fetch doble para aceptación/reintento, identidad
  interna, conflicto, HTTP de error, formato/tamaño, cancelación y ausencia de reintentos;
  valida respuestas y entradas sin inventar informes.
- `http.test.ts`: GraphQL con puertos dobles; sesión, cabeceras falsas, propietario
  cliente, códigos/correlación y análisis disponible tras fallar investigación.

Callbacks de Jest reciben fixtures y realizan aserciones. No se exportan servicios.
Ejecutar npm run validate o el target Docker validation. Los dobles no demuestran
integración con proveedores. La comprobación de servicios reales está separada en
tests/integration/services-real.int-spec.ts y compose.services-test.yaml.

- `investigation-read.test.ts`: transporta consultas al doble gRPC de Cases. Comprueba
  metadata, ID, estados, fechas persistidas, intento siguiente, JSON/bytes UTF-8, permisos,
  deadlines y respuestas inválidas sin fabricar informes.
