# Entrada REST de investigaciones

- `validation.ts`: InvestigationInput contiene ID y clave de idempotencia.
  investigationInput(value,retry) valida campos exactos y longitudes; no permite
  identidad cliente. Investigation define la respuesta pública. mapInvestigation(value)
  valida estado, intento, fechas presentes, fallo/informe coherentes y proyecta el
  informe sin propiedades extras. No genera contenido ni evidencias.
- `rest.gateway.ts`: InvestigatorGateway.submit(input,retry,context) define la
  aceptación. UnavailableInvestigatorGateway falla SERVICE_UNAVAILABLE.
  RestInvestigatorGateway(endpoint,fetcher?) envía POST fijo a /v1/investigations
  o /{id}/retry con identidad verificada y token interno distinto del JWT público.
  Exige 202/JSON, ID/caso coincidentes y respuesta <=64 KiB; bloquea redirecciones,
  cancela en <=5 s o presupuesto restante y sanea códigos. No reintenta mutaciones.

El servicio conserva propiedad, idempotencia, ejecución y persistencia en analysis.
El BFF no tiene cola ni almacenamiento de investigaciones. GetInvestigation aún
no existe en cases.proto: la consulta GraphQL falla cerrada; no consulta memoria
ni inventa un endpoint REST de lectura. Ver docs/service-contract-gaps.md.
