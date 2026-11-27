# Soporte de pruebas

- `auth-fixtures.ts`: user/admin/credentials contienen datos ficticios.
  `testConfig(overrides?)` retorna configuración con secreto solo de pruebas;
  `requestContext(overrides?)` genera contexto con deadline/correlación;
  `fakeAccounts()` retorna gateway de funciones Jest sustituibles, no cuentas reales.
- `grpc-double.ts`: ObservedCall guarda peticiones/metadata del doble.
  `startAccountsDouble(handlers?)` inicia servidor gRPC en un puerto libre de
  localhost, permite sobrescribir handlers para errores/timeouts y retorna
  target/calls/close. `respond(call,callback)` devuelve una cuenta fija con nombre
  de prueba para comprobar la proyección pública. fixturePath localiza
  `contracts/grpc/analysis.proto`, el mismo descriptor que usa el proveedor real.

Solo se importan desde pruebas. No se copian al contenedor runtime ni se habilitan
mediante variables de producción.

- `cases-fixtures.ts`: caseFixture/analysisFixture son respuestas ficticias con
  cero/LOW; fakeCases() retorna métodos Jest inyectables de CasesGateway.
- `cases-grpc-double.ts`: startCasesDouble(handlers?) retorna target, calls y
  close() del servidor doble; usa cases.proto real y registra metadata recibida.
  Los handlers opcionales reciben llamada/callback para respuestas y fallos controlados.

- services-fixtures.ts: pendingInvestigation es un trabajo ficticio;
  privateContext() retorna identidad de pruebas; fakeServices() retorna puertos
  Jest para reportes y REST. No persisten trabajos ni prueban servicios reales.
- reports-double.ts: startReportsDouble(handlers?) levanta gRPC localhost con el
  descriptor real y datos ficticios, registra method/request/metadata y retorna
  target/calls/close. Los handlers reciben llamada/callback para simular fallos.
- `workflow-reports-double.ts`: `startWorkflowReportsDouble(handlers?)` registra
  los descriptores reales de normalización y flujo privado en un servidor local;
  conserva llamadas y metadata, y permite probar errores gRPC con datos ficticios.

- `investigations-double.ts`: pendingJob es un trabajo sintético; startInvestigationDouble(handler?)
  registra GetInvestigationJob usando el descriptor versionado, conserva llamadas/metadata
  y retorna target y close(). Es un servidor de prueba, no persistencia real.
- `services-fixtures.ts`: fakeServices() incluye el puerto de lectura de investigaciones;
  privateContext() construye identidad de prueba y pendingInvestigation es una respuesta sintética.
