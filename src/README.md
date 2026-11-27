# Servidor de entrada

- `config.ts`: `loadConfig(env?)` valida variables y retorna AppConfig o error;
  `integer` valida límites numéricos. CONFIG es el token de inyección.
- `app.module.ts`: `AppModule.configure(config, accounts?, cases?, services?, tracking?, reportsWorkflow?)` retorna DynamicModule
  con gateway y servicios. El parámetro opcional permite dobles en pruebas; el
  arranque normal selecciona gRPC externo o indisponibilidad explícita.
- `application.ts`: `createApplication(config,gateway?,cases?,services?,tracking?,reportsWorkflow?)` compone NestJS y Apollo,
  monta POST `/graphql`, contexto y middleware; retorna app, server y `close()`
  para cerrar HTTP/Apollo, canales gRPC y cliente AMQP. No abre puerto hasta app.listen.
- `main.ts`: `main()` lee configuración, escucha, y registra cierre por señales.
  `shutdown()` impide cierres duplicados. Un fallo de inicio termina con código 1
  y mensaje saneado. No exporta componentes de negocio.

`cases/` adapta creación y consulta de casos/resultados privados;
`accounts/` adapta cuentas externas; `auth/` orquesta acceso; `security/` verifica
sesión y políticas; `graphql/` ejecuta SDL y límites; `http/` protege el transporte.
Dependencias: NestJS, Apollo Server, GraphQL, gRPC, Express y JWT.

connections/ valida conexiones y encapsula gRPC para antecedentes; reports/
proyecta resúmenes y adapta alta, detalle y revisión de reportes mediante `ReportsOperations`;
investigations/ acepta trabajos por REST; services/ compone
los adaptadores de ambas áreas. close() también libera el canal de reportes.
