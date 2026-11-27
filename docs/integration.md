# Correspondencia interna propuesta v1

El inventario inicial ya no describe el estado actual: existen contratos de reports
y tracking. La tabla siguiente conserva la propuesta original de correspondencia;
no acredita compatibilidad automática con esos contratos.
Para SR-T007 se consume el contrato/servidor de cuentas del PR #3 de analysis.
El adaptador y sus requisitos están en `accounts-gateway.md`.
Un contrato versionado aprobado posteriormente prevalece y exige revisar esta tabla.

## Correspondencia de operaciones

`IdentityContextV1` acompaña llamadas privadas y contiene los cuatro campos
definidos en `authorization.md`. No es un argumento público. Acceso anónimo a
cuentas lleva solo `correlationId` e identidad autenticada del BFF.
Paquete de cuentas: `scamradar.analysis.v1`, servicio AccountService.
Cases.CreateCase/GetCase/GetAnalysis consumen scamradar.cases.v1 del commit
ada5c79 de analysis, ver cases.md. domainReports usa NormalizeDomain/ListReportHistory;
investigation usa GetInvestigationJob. Las operaciones todavía sin adaptador conservan
su carácter de propuesta; el mapa ejecutable está en services.md.

| GraphQL v1 | Destino / operación (estado indicado arriba) | Entrada o adaptación mínima |
| --- | --- | --- |
| `register` | gRPC AccountService.Register | email, password; asignación USER en cuentas |
| `login` | gRPC AccountService.Authenticate | email, password; respuesta de identidad sin hash |
| `me` | gRPC AccountService.GetAccount | account_id derivado de context.subjectId |
| `createCase` | gRPC Cases.CreateCase | oferta + contexto; devolver caso persistido |
| `cases` | gRPC Cases.ListCases | page + contexto; filtrar por sujeto |
| `case` | gRPC Cases.GetCase | id + contexto |
| `analysis` | gRPC Cases.GetAnalysis | caseId + contexto; ausencia válida distinta de NOT_FOUND |
| `domainReports` | gRPC Reports.NormalizeDomain + ListReportHistory | dominio, page + contexto; proyección mínima por estado |
| `report` | gRPC Reports.GetReport | id + contexto; autor o ADMIN |
| `pendingReports` | gRPC Reports.ListPendingReports | page + contexto ADMIN |
| `createReport` | gRPC Reports.CreateReport | entrada + contexto; autor/estado asignados en reports |
| `reviewReport` | gRPC Reports.ReviewReport | entrada + contexto; comprobar rol vigente en AccountService.GetAccount |
| `followedDomains` | AMQP ListFollowedDomains | page + contexto |
| `followDomain` | AMQP FollowDomain | dominio + contexto |
| `unfollowDomain` | AMQP UnfollowDomain | dominio + contexto |
| `notifications` | AMQP ListNotifications | page + contexto |
| `markNotificationRead` | AMQP MarkNotificationRead | notificationId + contexto |
| `investigation` | gRPC Cases.GetInvestigationJob | id + contexto; persistencia en analysis |
| `startInvestigation` | REST POST /v1/investigations | caseId, idempotencyKey + contexto |
| `retryInvestigation` | REST POST /v1/investigations/{id}/retry | idempotencyKey + contexto |

REST devuelve 202 con trabajo persistido (`id`, `caseId`, estado y fechas);
investigator autoriza el caso y crea/reintenta el trabajo mediante analysis
antes de responder. No mantiene estado solo en memoria. El BFF proyecta
`Investigation`; las consultas posteriores van a analysis.
El fallo del proveedor no impide consultar el análisis por reglas.

## Tipos, estados y errores entre transportes

IDs como strings opacos, fechas UTC RFC 3339, enum con correspondencia explícita
y rechazo de valores desconocidos; nunca convertir un enum por posición.
Paginar en origen; no descargar tablas completas para filtrar en BFF.
gRPC necesita distinguir ausencia de análisis de caso no autorizado.
Normalización de dominio debe compartirse por especificación y pruebas de vectores,
sin usar nombre de vendedor como identidad. No inferir culpabilidad por coincidencia.

- Casos: `PENDING → ANALYZING → COMPLETED | FAILED`. Solo análisis cambia estado.
- Reportes: creación `PENDING`; revisión `PENDING → VALIDATED | DISCARDED`, con
  motivo, fecha, revisor auditado internamente e incremento de versión atómico.
  `expectedVersion >= 1`; conflicto si cambió. Reabrir/revisar estados finales
  queda fuera de v1. Solo `VALIDATED` cuenta como antecedente verificado.
- Investigación: `PENDING → RUNNING → COMPLETED | FAILED`; informe presente solo
  en COMPLETED; `failureCode` solo en FAILED. Reintento de FAILED vuelve a PENDING
  e incrementa `attempt` del mismo trabajo; informes previos no se duplican.
  Clave única por sujeto/operación/clave; repetición idéntica devuelve el resultado
  de esa aceptación y payload distinto genera CONFLICT. Un trabajo activo por caso.
- Seguimiento: FollowDomain es idempotente por sujeto/dominio; UnfollowDomain
  devuelve `removed: false` si ya no existe. Marcar leída preserva el primer `readAt`.

Mapear gRPC UNAUTHENTICATED/FORBIDDEN de negocio a códigos públicos; el estado
técnico PERMISSION_DENIED se convierte en FORBIDDEN para rol y NOT_FOUND para
propiedad según razón tipada acordada. INVALID_ARGUMENT → BAD_USER_INPUT,
ABORTED/ALREADY_EXISTS → CONFLICT (registro → REGISTRATION_REJECTED),
UNAVAILABLE → SERVICE_UNAVAILABLE, DEADLINE_EXCEEDED → TIMEOUT.
Sin razón segura o correspondencia conocida, INTERNAL_ERROR; nunca reenviar texto
interno. AMQP y REST usan los mismos códigos de negocio versionados.

## Propuesta AMQP interoperable, schemaVersion 1

Sin depender de sobres privados de NestJS. Mensaje JSON de petición:
`{schemaVersion:1, requestId, operation, correlationId, deadlineAt, identity, payload}`.
`identity` es IdentityContextV1; `correlationId` debe coincidir en sobre/contexto.
Propiedades AMQP: `contentType=application/json`, `messageId=requestId`,
`correlationId=requestId`, `replyTo` cola privada del BFF. Respuesta:
`{schemaVersion:1, requestId, correlationId, data, error}`; exactamente uno de
`data`/`error` es no nulo. Error: `{code, retryable}`, sin trazas.
La operación y versión son explícitas; rechazar versiones u operaciones desconocidas.
Autenticar productor/consumidor y restringir exchanges/colas por credenciales.
Colas durables, publicación persistente con confirmación; acuse tras persistir,
deduplicación por requestId y sujeto para mutaciones, máximo 3 reintentos con
backoff y cola de errores. No reejecutar mutaciones expiradas; reconciliar efectos.
El BFF no reintenta automáticamente ante timeout. Respuestas tardías no reabren
solicitudes vencidas. Confirmar TTL, retención de deduplicación y topología del servicio.

## Eventos, independientes de GraphQL

Sobre propuesto: `{eventId,eventType,schemaVersion:1,occurredAt,correlationId,payload}`.
`AnalysisCompleted`: payload mínimo `{analysisId,caseId,subjectId,domain}` con
domain nullable. `ReportValidated`: `{reportId,domain}`. No publicar texto de
oferta, credenciales o identidad de denunciante. `subjectId` solo permite que
tracking notifique al dueño del análisis; no se proyecta a otros suscriptores.
Tracking deduplica eventId antes de confirmar, registra consumo con notificación
en la misma transacción y aplica reintentos limitados/cola de errores.
Solo Reports emite ReportValidated tras validar; el BFF no fabrica eventos.

## Acuerdos pendientes de integración

Servicios gRPC: confirmar paquetes/métodos, identidad de servicio, identidad mínima,
paginación, proyección de antecedentes por estado, razones de error, concurrencia
de revisión y formato de evidencias/versiones de reglas.
Seguimiento mediante AMQP: confirmar operaciones, sobres, topología, autenticación, idempotencia,
retención, deadlines y payload/eventos. Con analysis/investigator: endpoints de
persistencia, reintentos atómicos y aceptación REST no bloqueante.
Para operaciones todavía propuestas no se declara compatibilidad gRPC/AMQP.
La integración comprobada de cuentas y casos se documenta por separado.

## Estado consumidor SR-T014

El mapa vigente está en services.md. Reportes se consume con el paquete real
reports.Reports, mediante NormalizeDomain/ListReportHistory, descriptor 7449a90.
El paquete scamradar.reports.v1 de la propuesta inicial no se utiliza. Las demás
operaciones de reportes de la tabla no corresponden a métodos consumibles actuales.
REST sigue el contrato /v1 de investigator d6b83ca (rama de investigaciones).
No existe aún GetInvestigation en analysis. Los bloqueos y el punto compartido
para el adaptador AMQP están documentados; no se inventan métodos o integración.
SR-T018 implementa el adaptador AMQP de seguimiento con el contrato v1 de tracking;
ver tracking.md.
