# Coordinación de adaptadores

`operations.ts` contiene:

- ServiceGateways: puertos reports/investigator/investigations; SERVICE_GATEWAYS es el token Nest.
- createServiceGateways(config): construye clientes reales para conexiones
  configuradas; en ausencia de destino utiliza adaptadores explícitos de indisponibilidad.
- ServiceOperations.execute(operation,args,context): exige identidad y delega
  domainReports/startInvestigation/retryInvestigation e investigation(id). Una operación
  sin contrato implementado responde SERVICE_UNAVAILABLE.
- ServiceOperations.close(): cierra los clientes gRPC de reportes y lectura de investigaciones.

AppModule registra los puertos y GraphQL aplica AccessGuard antes de delegar.
createApplication permite inyectar puertos dobles solo en pruebas. Fallos de estos
adaptadores no cambian el canal de casos/análisis ni recalculan sus resultados.

## Adaptador independiente de seguimiento

El adaptador de seguimiento vive en `src/tracking` como módulo independiente; no se
incorpora a `ServiceGateways` ni comparte el cliente gRPC de Reports/Investigator.
Consume el contrato AMQP v1 de `scamradar-tracking` y expone a GraphQL únicamente las
operaciones públicas registradas en `contracts/schema/operations.graphql`.

`src/graphql/schema.ts`, `src/app.module.ts` y `src/application.ts` son composición
compartida: el esquema enruta los campos a `TrackingOperations`, el módulo registra el
gateway y el cierre de la aplicación libera su conexión y cola de respuesta. Mantener
una sola integración en esos puntos evita duplicar raíces GraphQL, proveedores Nest o
recursos AMQP. El contrato, las variables y los límites se explican en
[`docs/tracking.md`](../../docs/tracking.md); la estructura por archivo está en
[`src/tracking/README.md`](../tracking/README.md).
