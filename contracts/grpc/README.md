# Contrato consumidor de analysis

`analysis.proto` es una copia sin modificaciones de `protos/analysis.proto` del
repositorio scamradar-analysis, commit `327d29efed4264a1268229b093730c273cca71e1`
(PR #3 integrado). El propietario del contrato es analysis; no se mantiene una
versión alternativa aquí. La copia permite construir el cliente y sus pruebas
sin depender de rutas de otros repositorios. Al actualizar, comparar con el origen.

Define `scamradar.analysis.v1.AccountService`, métodos Register, Authenticate y
GetAccount; mensajes de credenciales/identificador y Account con AccountRole.
El adaptador del BFF proyecta id/email/role, conserva USER=0 al deserializar y
rechaza ANALYST/REVIEWER en lugar de asignar permisos que no contempla GraphQL.
El servidor asigna full_name por defecto cuando no se envía; el BFF no fabrica nombres.

Los dobles unitarios utilizan este mismo descriptor, pero las pruebas contra el
servicio real son independientes y están en `tests/integration`.

## Casos v1

`cases.proto` es una copia exacta de protos/cases.proto de scamradar-analysis,
extensión aditiva de historial basada en ada5c7998820ee6b52ef4286db36d048346e4294,
rama feat/private-case-history. Define scamradar.cases.v1.Cases con ListCases, CreateCase,
GetCase, GetAnalysis y operaciones de trabajos de investigación; mensajes Case, AnalysisReply, Analysis, ActivatedRule,
Evidence y Thresholds; enums CaseStatus/RiskBand y entradas de oferta/identificador.
ListCases recibe page.first (opcional, 20 por defecto, 1–100) y page.after;
devuelve nodes y page_info (end_cursor/has_next_page). El cursor firmado es privado
y el orden estable es created_at/id descendente. GetAnalysis distingue found=false de errores de propiedad. La identidad viaja
por metadata autenticada, nunca como propietario cliente. GrpcCasesGateway usa
este descriptor; su correspondencia pública y configuración están en docs/cases.md.

## Antecedentes

reports.proto es copia exacta de ScamRadar.Reports.Api/Protos/reports.proto,
repositorio scamradar-reports, commit 44c31c40249c9355bcd2179d2eb8e955ae851b69.
Su paquete real es reports, servicio Reports; no publica versión de paquete.
Incluye NormalizeDomain, GetReportDetail, ListReportHistory y ReviewAdministrative.
El BFF solo consume las dos consultas por dominio compatibles para DomainReport.
No renombra mensajes ni añade propietario/versión al descriptor. Las incompatibilidades
y capacidades no utilizadas se documentan en docs/service-contract-gaps.md.

## Flujo privado de reportes

`report_workflow.proto` se copia de `ScamRadar.Reports.Api/Protos/report_workflow.proto`
del repositorio scamradar-reports, commit `16610f1198b22ce8628236d12e8d606caa0b1da3`.
Declara el servicio `scamradar.reports.v1.ReportWorkflow`, que contiene alta,
lectura privada, lista administrativa y revisión con versión esperada. Se conserva
el descriptor y el paquete reales; la única diferencia de esta copia es que el
import cambia de `Protos/reports.proto` a `reports.proto` para ubicar ambos archivos
en esta carpeta de contratos. Los mensajes de estado siguen siendo los del descriptor
`reports.proto`. La identidad viaja en metadata, sin propietario en los requests.

GetInvestigationJob recibe job_id y devuelve estado, case_id, attempt_count, max_attempts,
created_at, updated_at, failure_code y result_json. Las fechas e informe pertenecen a análisis.
Create/Retry/Start/Complete/FailInvestigationJob se conservan en la copia del descriptor;
el BFF inicia y reintenta a través del REST del investigador y solo usa la consulta gRPC.
