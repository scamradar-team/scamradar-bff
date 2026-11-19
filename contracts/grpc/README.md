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
commit 7853e52 (PR #4 integrado). Define scamradar.cases.v1.Cases con CreateCase,
GetCase y GetAnalysis; mensajes Case, AnalysisReply, Analysis, ActivatedRule,
Evidence y Thresholds; enums CaseStatus/RiskBand y entradas de oferta/identificador.
GetAnalysis distingue found=false de errores de propiedad. La identidad viaja
por metadata autenticada, nunca como propietario cliente. GrpcCasesGateway usa
este descriptor; su correspondencia pública y configuración están en docs/cases.md.

## Antecedentes

reports.proto es copia exacta de ScamRadar.Reports.Api/Protos/reports.proto,
repositorio scamradar-reports, commit 7449a90108840960ee13595d548aea77ad6c17ae.
Su paquete real es reports, servicio Reports; no publica versión de paquete.
Incluye NormalizeDomain, GetReportDetail, ListReportHistory y ReviewAdministrative.
El BFF solo consume las dos consultas por dominio compatibles para DomainReport.
No renombra mensajes ni añade propietario/versión al descriptor. Las incompatibilidades
y capacidades no utilizadas se documentan en docs/service-contract-gaps.md.
