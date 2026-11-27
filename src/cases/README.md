# Adaptación de casos privados

- `types.ts`: CreateCaseInput define oferta/vendedor/enlace opcional; CaseView,
  AnalysisView, RuleView y EvidenceView describen las proyecciones públicas.
- `cases.gateway.ts`: CasesGateway define create(input,context), get(id,context),
  analysis(caseId,context), list(page,context) y close(); retornan promesas de caso/análisis nullable o conexión paginada.
  CASES_GATEWAY permite inyección. UnavailableCasesGateway responde SERVICE_UNAVAILABLE.
- `cases.service.ts`: CasesService.execute(operation,args,context) exige identidad,
  valida entradas y delega cases, createCase, case o analysis sin calcular puntuaciones.
- `validation.ts`: validateCaseInput(value) retorna entrada recortada con campos
  permitidos y límites del SDL; validateCaseId(value) valida el identificador opaco.
  Ambas rechazan entradas incorrectas con BAD_USER_INPUT. Analysis normaliza dominios.
- `grpc-cases.gateway.ts`: GrpcCasesGateway(config) carga cases.proto y configura
  el canal al mismo servicio de analysis que cuentas. create/get/list/analysis adaptan
  peticiones, envían identidad verificada y credencial interna, aplican deadline
  de hasta 3 segundos y traducen errores sin detalles privados. close() cierra el canal.
- `mapping.ts`: mapCase(value) proyecta campos públicos; mapAnalysis(value,caseId)
  comprueba correspondencia, puntuación, banda y estructura básica. Conserva
  resultados del proveedor, cero, LOW y ausencia nullable; nunca recalcula riesgo.
- `history.ts`: `validateCasePage(value)` valida `first` (1–100, 20 por defecto)
  y cursor `after` de hasta 512 caracteres, sin propietario. `mapCaseConnection(value,first)`
  comprueba el tamaño y la página del proveedor, proyecta casos públicos y convierte
  cursor vacío de protobuf a `null`. Usa `CasePage` y `CaseConnection` de `types.ts`.

Depende de GraphQL de entrada, RequestContext, configuración, gRPC y contrato
scamradar.cases.v1. La propiedad se comprueba en analysis; no se recibe userId.
