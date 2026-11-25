# Coordinación de investigaciones

- `validation.ts`: InvestigationInput, Investigation y el informe público. investigationId(value)
  e investigationInput(value,retry) validan identificadores y claves sin aceptar propietario.
  mapInvestigation(value) exige estados, intentos, fechas UTC coherentes e informe/fallo
  compatibles; proyecta únicamente los campos públicos y limita listas y textos.
- `rest.gateway.ts`: InvestigatorGateway.submit(input,retry,context) acepta o reintenta con
  POST al origen fijo configurado. RestInvestigatorGateway envía identidad verificada y Bearer
  interno, exige 202 JSON de hasta 64 KiB, bloquea redirecciones y cancela al vencer el plazo
  de 5 s o el presupuesto restante. No reintenta automáticamente mutaciones.
- `grpc.gateway.ts`: InvestigationReader.get(id,context) consulta GetInvestigationJob en
  análisis con identidad y credencial interna. GrpcInvestigationReader verifica correspondencia
  de ID, tipo de trabajo, intentos, JSON de hasta 64 KiB y fechas persistidas. PENDING proyecta
  el siguiente intento; los demás estados, el intento actual. close() cierra su conexión.
- UnavailableInvestigatorGateway y UnavailableInvestigationReader responden
  SERVICE_UNAVAILABLE cuando no hay destino configurado.

ServiceOperations conecta estos puertos con GraphQL. Análisis conserva propiedad, estados,
claves, fechas e informes; el BFF no guarda un estado alternativo ni genera evidencia.
