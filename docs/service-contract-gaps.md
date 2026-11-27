# Compatibilidad de contratos

## Investigación persistida

Cases v1 incluye GetInvestigationJob y devuelve fechas, caso, intentos, código de fallo
e informe JSON persistidos. La copia del descriptor coincide con análisis ada5c79.
El BFF acepta trabajos y reintentos mediante REST del investigador y lee su estado
mediante gRPC. Cada llamada propaga identidad verificada; los errores de propiedad
se presentan como NOT_FOUND. La ejecución del modelo sigue siendo asíncrona.

La aceptación, informe completado, fallo del proveedor y reintento se verifican con
los servicios reales en Docker; solamente el modelo es simulado. Esa verificación
no acredita credenciales, cuota ni resultados de un proveedor externo.

## Antecedentes

reports.Reports ofrece NormalizeDomain y ListReportHistory para domainReports.
La proyección pública conserva estados y evita exponer identidad o texto privado.
El contrato no devuelve reviewedAt: se conserva null, sin fabricar una fecha.

Alta, detalle privado y moderación usan el contrato aditivo
`scamradar.reports.v1.ReportWorkflow` del proveedor: CreateReport, GetReport,
ListPendingReports y ReviewReport. La identidad viaja por metadata interna;
las revisiones llevan expectedVersion y motivo. No se reutiliza ReviewAdministrative
para suplir campos que no ofrece. Ver [reports-workflow.md](reports-workflow.md).

## Historial privado

Cases v1 ofrece ListCases con paginación por fecha/ID y cursor firmado ligado
al sujeto. El BFF valida página y proyecta casos, sin consultar tablas ajenas.
Los contratos copiados y sus revisiones se describen en contracts/grpc/README.md.
Seguimiento y notificaciones usan el módulo AMQP independiente de tracking.
