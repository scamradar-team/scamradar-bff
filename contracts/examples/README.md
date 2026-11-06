# Ejemplos ficticios de contrato

`operations.graphql` contiene una operación nombrada por cada campo de entrada.
Los archivos `access.json`, `cases.json`, `reports.json`, `tracking.json` e
`investigations.json` contienen `operationName`, `variables` y `response` para
esas operaciones. `errors.json` muestra respuestas públicas de acceso/validación
y fallo temporal. Todos los dominios y datos son ficticios; ningún token es real.

Para formar una petición HTTP, enviar `query` con el documento GraphQL,
`operationName` del ejemplo y sus `variables`. En operaciones privadas agregar
`Authorization: Bearer <token válido>`; el valor ficticio de los ejemplos no sirve.
Las respuestas se incluyen como objetos completos `{data: ...}` o `{data:null,errors:...}`.

Las pruebas validan documentos, coerción de variables y forma/tipos de respuestas
mediante ejecución local con datos fijos. No hay backend, JWT o proveedor real.
Los valores de puntuación/pesos/umbrales son ilustrativos; no definen el algoritmo.
El ejemplo de investigación completada referencia evidencia del caso, reconoce
información faltante y no convierte un reporte pendiente en antecedente validado.
El reintento ejemplifica otro trabajo previamente fallido, no el trabajo completado.

`access.json`: registro, login y cuenta propia. `cases.json`: alta, listado,
detalle y análisis. `reports.json`: alta, antecedentes con estados diferenciados,
detalle privado y revisión administrativa. `tracking.json`: suscripción, baja y
notificaciones propias. `investigations.json`: aceptación, consulta y reintento.
