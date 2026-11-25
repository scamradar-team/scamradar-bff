# Mapa de conexiones del BFF · SR-T014

El SDL GraphQL v1 conserva campos, permisos y nullability. No se calculan reglas,
se moderan reportes ni se guardan trabajos en el BFF. Los destinos vienen únicamente
de variables del servidor; nunca de una URL de oferta ni de argumentos GraphQL.

| Entrada GraphQL | Servicio/contrato | Conexión y estado |
| --- | --- | --- |
| register/login/me | analysis AccountService v1, analysis.proto | gRPC real existente |
| createCase/case/analysis | analysis Cases v1, cases.proto | gRPC real existente; lectura incluye reglas/evidencias |
| domainReports | reports.Reports, reports.proto sin versión de paquete | NormalizeDomain + ListReportHistory reales; solo resumen |
| startInvestigation/retryInvestigation | investigator REST /v1 | POST con identidad y clave; aceptación persistida en análisis |
| investigation | analysis Cases v1, GetInvestigationJob | lectura real de estado/informe, fechas y propietario |
| seguimiento/notificaciones | tracking contracts/v1, schemaVersion 1 | punto de integración reservado a SR-T018; no se implementa AMQP aquí |

Los antecedentes pendientes se muestran PENDING. Solo VALIDATED se interpreta
como antecedente revisado, sin atribuir identidad ni culpabilidad al vendedor.
El proveedor de reportes no entrega reviewedAt: se mantiene null. No se reenvía
texto libre, título, URL ni identidad de denunciante en domainReports. Cursor HMAC
ligado a sujeto, operación y dominio, first 1–100. La consulta/paginación se hace
en origen, con su limitación de offsets bajo modificaciones concurrentes.

## Variables de conectividad

| Variables | Uso |
| --- | --- |
| ACCOUNTS_PROTO_PATH, ACCOUNTS_GRPC_SERVICE | descriptor y servicio existente de cuentas |
| ACCOUNTS_GRPC_TARGET, ACCOUNTS_INTERNAL_TOKEN, ACCOUNTS_CA_PATH, ACCOUNTS_ALLOW_INSECURE | destino/credencial/transporte de analysis para cuentas, casos y lectura de investigaciones |
| REPORTS_GRPC_TARGET, REPORTS_INTERNAL_TOKEN, REPORTS_CA_PATH, REPORTS_ALLOW_INSECURE | destino host:puerto, token y CA de reportes; descriptor incluido |
| INVESTIGATOR_URL, INVESTIGATOR_INTERNAL_TOKEN | origen HTTP/HTTPS fijo y Bearer de servicio para REST |
| CORS_ORIGINS | orígenes explícitos del frontend |

El token REST es interno, nunca el JWT del usuario. En desarrollo se permite HTTP
para REST y gRPC sin TLS solo si se habilita explícitamente. Producción exige HTTPS
y CA gRPC. No se aceptan orígenes REST con ruta, query, fragmento o credenciales.
El ejemplo de entorno no contiene valores secretos. Compose transmite las variables;
REPORTS_CA_PATH puede usar el montaje existente /run/tls de ACCOUNTS_TLS_DIR.
Si falta un destino se responde indisponibilidad, sin usar datos de demostración.

## Identidad, propiedad y fallos

AccessGuard verifica cada operación raíz, incluidos alias, y construye
IdentityContextV1 desde el JWT: subjectId, role, correlationId y authVersion=1.
Los clientes gRPC envían x-internal-token, x-correlation-id y x-scamradar-identity.
REST envía identity en el cuerpo y x-correlation-id. El usuario no puede proporcionar
propietario ni rol. Analysis valida propiedad de casos; investigator debe delegarla
a la persistencia de analysis antes de aceptar/reintentar. Un ID no autoriza.
No se habilitan detalles privados o revisiones incompatibles del proveedor de reportes.

Presupuesto HTTP existente: 10 s. Cada llamada gRPC usa como máximo 3 s; REST,
5 s; ambos acotados por el tiempo restante. REST solo admite 202 JSON <=64 KiB
y deshabilita redirecciones. La lectura gRPC limita sus JSON a 64 KiB UTF-8. No espera al modelo y no reintenta mutaciones.
Una respuesta tardía, incompatible o un ID/caso distinto nunca se presenta como éxito.

| Origen | Código público |
| --- | --- |
| gRPC INVALID_ARGUMENT / HTTP 400 | BAD_USER_INPUT |
| gRPC NOT_FOUND/PERMISSION_DENIED / HTTP 403–404 | NOT_FOUND |
| gRPC ABORTED/ALREADY_EXISTS/FAILED_PRECONDITION / HTTP 409 | CONFLICT |
| gRPC DEADLINE_EXCEEDED / HTTP 504 / cancelación REST por deadline | TIMEOUT |
| gRPC UNAVAILABLE/UNIMPLEMENTED/CANCELLED / HTTP 502–503 / fallo de red | SERVICE_UNAVAILABLE |
| HTTP 429 | RATE_LIMITED |
| HTTP 401 interno | SERVICE_UNAVAILABLE (fallo de conexión interna, no del JWT público) |
| gRPC UNAUTHENTICATED | UNAUTHENTICATED |
| otros | INTERNAL_ERROR |

No se copia el mensaje interno; se conserva correlación pública. PERMISSION_DENIED
se presenta como NOT_FOUND para no distinguir la existencia de recursos ajenos.
La caída del investigador no modifica casos ni puntuaciones y permite continuar
consultando análisis en solicitudes independientes. Se respeta la propagación de
null de GraphQL cuando falla un campo raíz no nulo en una consulta conjunta.

## Límites de integración

Los contratos publicados de análisis e investigador permiten aceptación REST y lectura
gRPC persistida. El BFF conserva fechas de origen y valida el tipo de trabajo antes de
proyectar el informe. Un reintento PENDING muestra el siguiente intento; los estados
terminales muestran el último realizado. Un mismo reenvío no genera un informe local.
El mapa de propuestas restante en integration.md no acredita implementaciones nuevas.
SR-T018 conserva el adaptador AMQP: ubicarlo en su módulo y registrar una vez su
composición según src/services/README.md, sin duplicar los resolvers o crear otro BFF.

Pruebas y reproducción: service-verification.md. Primer smoke kind: deploy/smoke.
