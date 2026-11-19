# Ejecución GraphQL

- `schema.ts`: `createSchema(auth,guard,cases,services)` lee el SDL modular existente, exige una
  política válida por operación y asigna resolvers envueltos por AccessGuard.
  login/register/me delegan a AuthService; createCase/case/analysis a CasesService.
  Las demás operaciones fallan como no disponibles después de autorizar.
- `input-limits.ts`: `inputLimits` es ValidationRule; Document exige una operación
  y OperationDefinition recorre campos/fragments con `inspect(selectionSet,depth,
  fragments)` para limitar profundidad/campos expandidos y evitar ciclos.
  Reporta BAD_USER_INPUT antes de invocar servicios.
- `error-plugin.ts`: errorPlugin implementa requestDidStart/didEncounterErrors
  para añadir correlación generada del contexto a todos los errores GraphQL.

Depende de GraphQL, Apollo y servicios de entrada. El SDL sigue siendo la fuente
de verdad pública; no se añaden argumentos de propietario ni cambios de campos.

ServiceOperations recibe domainReports, startInvestigation y retryInvestigation
tras la guarda. investigation falla explícitamente mientras no exista contrato
persistido. Los campos de seguimiento conservan su composición pendiente de SR-T018;
no se agregan resolvers duplicados ni otro esquema.
