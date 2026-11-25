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

Las operaciones adicionales de alta, detalle privado y moderación requieren contratos
de propietario, versiones y revisión compatibles antes de habilitarse. GetReportDetail
exige además dominio y no equivale a report(id); ReviewAdministrative no aporta la
identidad/versionado exigidos por el contrato público. El BFF conserva indisponibilidad
explícita para operaciones sin un adaptador compatible.

## Puntos de extensión

El historial requiere un ListCases autorizado del proveedor. Seguimiento/notificaciones
utilizan los contratos AMQP v1 de tracking y su módulo independiente. Los puntos de
composición compartidos están en src/services/README.md. Su implementación no cambia
el transporte gRPC/REST de investigaciones ni el contrato GraphQL existente.
