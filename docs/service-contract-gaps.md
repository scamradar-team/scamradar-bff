# Contratos pendientes que afectan a SR-T014

Revisión del 19 de noviembre de 2026 de todas las ramas remotas disponibles, sin
editar proveedores. El SDL público se conserva; no se añaden RPC ni campos ficticios.

## Estado persistido de investigaciones

Analysis origin/main 7853e52 solo expone CreateCase/GetCase/GetAnalysis en Cases.
No existe GetInvestigation ni persistencia de trabajos/informes en su contrato.
Investigator tiene REST en la rama feat/agent-investigation-report, revisión
d6b83ca3f4924696bc3676fec63ea7f6e65bcce8; su InvestigationGateway real responde
PersistenceUnavailableError. El propio proveedor documenta esa limitación en
docs/persistencia-investigaciones.md. Su main todavía solo tiene salud/MCP base.

Para cerrar la lectura requerida se necesita un contrato aprobado de analysis
que reciba ID del trabajo y contexto autenticado, compruebe propiedad y devuelva
los campos Investigation del SDL: id, caseId, status, attempt, createdAt, updatedAt,
failureCode e informe estructurado. Debe distinguir NOT_FOUND, conflicto y fallos
sin filtrar datos. La propuesta existente de investigator es referencia pendiente,
no un descriptor gRPC aprobado. No se ha creado una copia alternativa en el BFF.

La aceptación REST del BFF está implementada contra el contrato de esa rama;
el proveedor aún no puede aceptar una investigación persistida real. investigation
responde SERVICE_UNAVAILABLE hasta que exista el RPC. No se conserva estado local,
no se consulta directamente una base ajena y no se presenta un doble como integración.
La revisión de main/ramas se debe repetir al recibir el contrato aprobado.

## Capacidad actual de antecedentes

reports origin/main 7449a90 expone NormalizeDomain, GetReportDetail,
ListReportHistory y ReviewAdministrative. Se usa la consulta por dominio para
la proyección pública DomainReport, sin title/description privados. No aporta
reviewedAt: se devuelve null, no una fecha inventada. No normaliza IDNA a ASCII;
los resultados que incumplen el formato público se rechazan.

Las operaciones privadas report/createReport/pendingReports/reviewReport del SDL
no quedan habilitadas: faltan autor autenticado, versión, revisiones y métodos de
creación/lista administrativa compatibles. GetReportDetail exige además dominio,
que report(id) no recibe, y description representa OriginalUrl, no el relato.
ReviewAdministrative no recibe expectedVersion ni autentica al revisor. No es
válido descartar esas restricciones o rellenar campos para aparentar compatibilidad.
Su evolución pertenece al proveedor; no se implementó moderación alternativa.
El servicio actual tampoco verifica metadata interna: la prueba se limita a una
red Docker privada y lectura de resúmenes autorizada por JWT en el BFF.

## Historial y seguimiento

Cases.ListCases tampoco existe en el descriptor actual. cases(page) conserva
indisponibilidad explícita; no se fabrica historial ni se filtran tablas en el BFF.
El adaptador AMQP es responsabilidad de SR-T018. Contratos existentes: tracking
contracts/v1, schemaVersion 1. El mapa de conexión y los puntos de composición
compartidos están en services.md y src/services/README.md. No se editaron módulos
AMQP ni se enviaron mensajes a integrantes del equipo.

## Cierre de la tarea

El avance del BFF se puede revisar y probar. No se debe marcar SR-T014 completa
hasta verificar aceptación y lectura persistida de investigaciones con los servicios
reales. La comprobación automática
con dobles valida el contrato consumidor, sin acreditar la persistencia pendiente.
