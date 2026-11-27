# Operaciones privadas de reportes

Esta carpeta implementa las cuatro operaciones GraphQL `report`, `createReport`,
`pendingReports` y `reviewReport` usando el servicio `ReportWorkflow` real. El
compositor del BFF registra `ReportsOperations` y provee el token
`REPORTS_WORKFLOW_GATEWAY`; comparte `config.reports` y el `GrpcConnection` sin
reemplazar el gateway de antecedentes por dominio.

- `workflow.gateway.ts`: `ReportsWorkflowGateway` define lectura, alta, pendientes,
  revisión y cierre. `GrpcReportsWorkflowGateway` valida entrada, normaliza dominio,
  pasa contexto al transporte y ejecuta mapeo; usa `UnavailableReportsWorkflowGateway`
  para ausencia de conexión. La identidad se envía en metadata interna autenticada.
- `workflow.operations.ts`: `ReportsOperations.execute(operation,args,context)` enruta
  el nombre GraphQL y entrega `input`, `id` o `page`; `close()` cierra el canal.
- `workflow.provider.ts`: declara el token Nest para inyectar el gateway.
- `workflow-types.ts`: define las vistas GraphQL de reporte, revisión y conexión.
- `workflow-mapping.ts`: valida las respuestas gRPC y proyecta enum y fechas al
  contrato; los datos incompletos o incompatibles producen `SERVICE_UNAVAILABLE`.
- `workflow-cursor.ts`: firma y valida offsets de `pendingReports`, ligados al
  usuario y aislados de cursores de antecedentes.
- `pagination.ts`: valida el tamaño común de página y firma cursores de `domainReports`.
- `reports.gateway.ts`: implementa antecedentes públicos por dominio por separado.

`GrpcConnection` limita cada RPC al deadline de la petición y a tres segundos,
envía token interno, correlation ID e identidad verificada, y transforma fallos
gRPC en códigos públicos seguros. La propiedad de `report` y la política de alta
se validan de nuevo en el servidor Reports; pendientes y revisión requieren rol
ADMIN en el límite GraphQL y en el adaptador.
