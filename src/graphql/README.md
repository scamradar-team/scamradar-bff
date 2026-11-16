# Ejecución GraphQL

- `schema.ts`: `createSchema(auth,guard)` lee el SDL modular existente, exige una
  política válida por operación y asigna resolvers envueltos por AccessGuard.
  Solo login/register/me delegan a AuthService. El resto falla explícitamente
  como no disponible después de autorizar; no simula lógica de negocio.
- `input-limits.ts`: `inputLimits` es ValidationRule; Document exige una operación
  y OperationDefinition recorre campos/fragments con `inspect(selectionSet,depth,
  fragments)` para limitar profundidad/campos expandidos y evitar ciclos.
  Reporta BAD_USER_INPUT antes de invocar servicios.
- `error-plugin.ts`: errorPlugin implementa requestDidStart/didEncounterErrors
  para añadir correlación generada del contexto a todos los errores GraphQL.

Depende de GraphQL, Apollo y servicios de entrada. El SDL sigue siendo la fuente
de verdad pública; no se añaden argumentos de propietario ni cambios de campos.
