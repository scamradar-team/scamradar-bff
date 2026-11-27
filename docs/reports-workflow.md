# Flujo privado de reportes

El BFF expone `report`, `createReport`, `pendingReports` y `reviewReport` desde el
SDL existente. `ReportsOperations.execute(operation,args,context)` enruta esas cuatro
operaciones; el compositor registra el token `REPORTS_WORKFLOW_GATEWAY` y puede
inyectar un gateway de pruebas. `GrpcReportsWorkflowGateway` usa la configuración
`REPORTS_GRPC_TARGET` ya cargada, sin alterar los consumidores gRPC existentes.

La lectura privada y la creación requieren sesión. `GetReport` aplica propiedad
del autor o rol administrador en el servidor Reports; no se acepta un ID de autor
desde GraphQL. Las pendientes y la revisión requieren rol ADMIN en el BFF y en el
servidor. Toda llamada envía la identidad JWT verificada por metadata interna,
junto con correlación y credencial de servicio. El transporte limita cada RPC al
deadline de la petición o tres segundos y sanea errores. `ABORTED`, `ALREADY_EXISTS`
y `FAILED_PRECONDITION` se presentan como `CONFLICT`; `PERMISSION_DENIED` como
`NOT_FOUND`, evitando revelar recursos privados.

Antes de crear, `NormalizeDomain` del servicio legacy valida y canonicaliza el
dominio. Después `CreateReport` almacena contenido que el servicio vuelve a
validar. `ReviewReport` manda `expectedVersion`; el conflicto concurrente se
conserva como conflicto público. `pendingReports` pagina con offsets del contrato
real y cursor HMAC ligado a la cuenta. El cursor no se comparte con `domainReports`.

`workflow.gateway.ts` declara el puerto y el adaptador gRPC; `workflow.operations.ts`
enruta los argumentos GraphQL; `workflow.provider.ts` define el token de DI;
`workflow-types.ts` contiene las vistas; `workflow-mapping.ts` comprueba forma,
límites, estados y fechas de las respuestas; `workflow-cursor.ts` firma los cursores.
Los detalles de archivo y la conexión con el resto del módulo están en
[`src/reports/workflow.md`](../src/reports/workflow.md). El origen y la única
diferencia del descriptor copiado están en [`contracts/grpc/README.md`](../contracts/grpc/README.md).

Las pruebas unitarias ejercitan ambos descriptores reales contra un servidor local
doble; no prueban despliegue ni base real. La prueba con servicio real, cuando se
ejecuta, se documenta en `docs/history-reports-verification.md` y requiere su
entorno Docker de integración.
