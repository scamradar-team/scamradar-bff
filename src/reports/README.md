# Antecedentes por dominio

- `reports.gateway.ts`: ReportsGateway.list(domain,page,context) retorna
  DomainReports (nodes y pageInfo). DomainReport es la proyección mínima del SDL.
  UnavailableReportsGateway falla explícitamente si falta conexión.
  GrpcReportsGateway(endpoint,secret) consume reports.Reports: normaliza en origen,
  valida el formato público, consulta ListReportHistory y proyecta solo ID, dominio,
  estado y fecha. No expone title/description del proveedor. PENDING conserva su
  estado; no se convierte en antecedente validado. close() libera el canal.
- `pagination.ts`: validatePage(value) valida first 1–100 y after hasta 512.
  ReportCursor(secret).encode(offset,subject,domain) genera cursor firmado;
  decode(cursor,subject,domain) valida firma, operación, versión y ámbito, retornando
  offset entero del proveedor. Un cursor ajeno/manipulado produce BAD_USER_INPUT.

Depende de GrpcConnection y contracts/grpc/reports.proto. reviewedAt queda null:
el contrato actual no proporciona esa fecha. No se inventan revisiones, propietarios
ni versiones. La paginación por offset conserva las limitaciones de concurrencia
propias del proveedor; no promete una instantánea estable durante inserciones.
