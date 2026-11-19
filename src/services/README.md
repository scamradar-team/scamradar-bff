# Coordinación de adaptadores

`operations.ts` contiene:

- ServiceGateways: puertos reports/investigator; SERVICE_GATEWAYS es el token Nest.
- createServiceGateways(config): construye clientes reales para conexiones
  configuradas; en ausencia de destino utiliza adaptadores explícitos de indisponibilidad.
- ServiceOperations.execute(operation,args,context): exige identidad y delega
  domainReports/startInvestigation/retryInvestigation. Cualquier operación sin
  contrato implementado responde SERVICE_UNAVAILABLE, incluida investigation.
- ServiceOperations.close(): cierra el cliente gRPC de reportes.

AppModule registra los puertos y GraphQL aplica AccessGuard antes de delegar.
createApplication permite inyectar puertos dobles solo en pruebas. Fallos de estos
adaptadores no cambian el canal de casos/análisis ni recalculan sus resultados.

## Punto de extensión para seguimiento

El adaptador AMQP queda reservado a SR-T018. Su módulo debe vivir en src/tracking
con pruebas propias y consumir los contratos v1 de tracking; no duplicar schema.ts,
AppModule ni application.ts. Esos tres archivos son puntos de composición compartidos:
registrar allí el módulo/puerto una sola vez y enrutar únicamente operaciones de
seguimiento. No hay consumidor RabbitMQ, conexión ni simulación AMQP en esta entrega.
