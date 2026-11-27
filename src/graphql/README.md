# Ejecución GraphQL

- `schema.ts`: `createSchema(auth,guard,cases,services,tracking?,reports?)` lee el SDL modular existente, exige una
  política válida por operación y asigna resolvers envueltos por AccessGuard.
  login/register/me delegan a AuthService; cases/createCase/case/analysis a CasesService.
  report/pendingReports/createReport/reviewReport delegan a ReportsOperations.
- `input-limits.ts`: `inputLimits` es ValidationRule; Document exige una operación
  y OperationDefinition recorre campos/fragments con `inspect(selectionSet,depth,
  fragments)` para limitar profundidad/campos expandidos y evitar ciclos.
  Reporta BAD_USER_INPUT antes de invocar servicios.
- `error-plugin.ts`: errorPlugin implementa requestDidStart/didEncounterErrors
  para añadir correlación generada del contexto a todos los errores GraphQL.

Depende de GraphQL, Apollo y servicios de entrada. El SDL sigue siendo la fuente
de verdad pública; no se añaden argumentos de propietario ni cambios de campos.

ServiceOperations recibe domainReports, startInvestigation, retryInvestigation e investigation
tras la guarda. TrackingOperations recibe los cinco campos de seguimiento. Las operaciones
administrativas comprueban el rol vigente mediante Accounts antes de delegar a Reports.
Un proveedor no configurado devuelve indisponibilidad explícita.
