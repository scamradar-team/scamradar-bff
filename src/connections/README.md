# Conexiones internas

- `config.ts`: GrpcEndpoint y RestEndpoint definen destinos fijos y credenciales;
  ServiceConfig agrupa reportes e investigador. loadConnections(env,production)
  retorna conexiones opcionales o rechaza configuración incompleta, URLs con
  credenciales/rutas o transporte inseguro en producción. No imprime valores.
- `grpc.ts`: GrpcConnection(endpoint,proto,packageName,serviceName) carga el
  descriptor existente, resuelve paquetes anidados y abre canal TLS o excepción explícita de desarrollo.
  call(method,input,context) retorna una promesa, exige identidad, transmite token
  interno/correlación/identidad verificada y limita la espera a 3 s o el presupuesto
  restante. Traduce códigos gRPC a PublicError sin mensajes internos. close() cierra.

Se consume desde reportes y lectura de investigaciones; cuentas/casos conservan su conexión existente para no
cambiar contratos ni configuración de consumidores. Ningún destino procede de ofertas.

PERMISSION_DENIED se proyecta como NOT_FOUND para no distinguir recursos privados ajenos.
FAILED_PRECONDITION/ALREADY_EXISTS/ABORTED se proyectan como CONFLICT; CANCELLED,
UNAVAILABLE y UNIMPLEMENTED, como SERVICE_UNAVAILABLE. Nunca se reenvía el detalle interno.
