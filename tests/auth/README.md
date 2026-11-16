# Pruebas de autenticación

- `token.test.ts`: firma, claims, algoritmo, emisor/audiencia, expiración y cabeceras inválidas.
- `auth-service.test.ts`: validaciones de entrada, delegación de cuentas, registro
  USER, proyección sin hash, propiedad de me y comprobación de rol vigente.
- `config-limits.test.ts`: configuración, ventanas de cuota, memoria acotada y errores saneados.
- `http-access.test.ts`: servidor NestJS/Apollo mediante supertest; registro/login,
  me, aislamiento entre usuarios, rechazo de roles/propietarios cliente, alias,
  acceso administrativo y saneamiento de fallos. Inyecta un gateway doble.
- `http-limits.test.ts`: cuotas por IP/alias, lotes, JSON/tamaño, POST, CORS y
  validación de profundidad/fragments antes de delegar a cuentas.
- `grpc.test.ts`: GrpcAccountsGateway contra un doble gRPC de localhost con
  el descriptor real de analysis; verifica metadata, payload, deadline y errores.
  `connect(handlers?)` retorna gateway/servidor y registra cierres para afterEach.
- `grpc-http-flow.test.ts`: recorrido GraphQL → JWT → me con transporte gRPC real
  hacia el doble. Comprueba además el fallo explícito sin contrato configurado.

Los callbacks Jest verifican fixtures/casos parametrizados. No acceden a bases,
servicios desplegados o credenciales reales. Estos resultados no acreditan
integración con el servicio de cuentas de analysis ni propiedad de casos reales.
