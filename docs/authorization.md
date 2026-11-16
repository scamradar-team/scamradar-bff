# Identidad y autorización de entrada v1

## Identidad confiable

El cliente envía `Authorization: Bearer <accessToken>`. El BFF verifica firma con
algoritmo permitido explícitamente, emisor, audiencia, `exp`, `nbf` si existe y
`sub`; rechaza tokens malformados, expirados o de otro entorno. Duración máxima
propuesta: 15 minutos; sin renovación en v1. No registrar tokens o contraseñas.
El frontend mantiene el token en memoria; recargar exige iniciar sesión.
No se usan cookies de autenticación en v1. Configurar CORS con orígenes explícitos.

Claims mínimos: `sub` (ID de cuenta), `role` (`USER` o `ADMIN`), `iss`, `aud`,
`iat`, `exp`, `jti`. El registro no acepta rol y crea exclusivamente `USER`.
Cuentas verifica contraseña con hash y devuelve identidad; solo el BFF firma JWT.
La creación de administradores queda fuera de las operaciones públicas.
Una sesión puede conservar el rol hasta expirar; revocación inmediata exige
un acuerdo posterior o comprobación adicional contra cuentas antes de moderar.
Para `reviewReport` se exige además confirmar rol activo con cuentas.

Contexto interno mínimo v1: `subjectId`, `role`, `correlationId`, `authVersion: 1`.
No incluye correo, contraseña o token del proveedor. Se construye a partir de
la sesión verificada; nunca desde argumentos GraphQL ni cabeceras de identidad
proporcionadas por el cliente. `correlationId` lo genera el BFF para cada solicitud.
Los servicios solo confían en contexto transmitido por BFF/servicios autenticados,
con identidad de servicio (mTLS o credencial interna rotada, acuerdo pendiente).
No basta estar en una red interna ni enviar `subjectId` sin autenticar al emisor.

| Campo interno | Tipo y restricción | Origen |
| --- | --- | --- |
| `subjectId` | string opaco de 1–128 caracteres, obligatorio | Claim `sub` verificado |
| `role` | string enum `USER` o `ADMIN`, obligatorio | Rol verificado; vigente al moderar |
| `correlationId` | string UUID v4, obligatorio | Generado por BFF y propagado sin sustituir |
| `authVersion` | entero literal `1`, obligatorio | Versión del contexto |

Ejemplo ficticio del contexto de una llamada privada:

```json
{
  "subjectId": "account-demo-1",
  "role": "USER",
  "correlationId": "12c9d710-8f18-42c8-9459-4b1a69cecc23",
  "authVersion": 1
}
```

El receptor rechaza campos obligatorios ausentes, roles o versiones desconocidos.
Las credenciales de acceso viajan exclusivamente por transporte cifrado; el
contexto no sustituye la autenticación del servicio que realiza la llamada.

## Matriz completa

`Propio` exige que el servicio propietario filtre/autorice por `subjectId`.
Un administrador no obtiene acceso general a casos privados.

| Operación | Sin sesión | USER | ADMIN | Alcance |
| --- | --- | --- | --- | --- |
| `register` | Sí | Sí | Sí | Crea USER, nunca eleva rol |
| `login` | Sí | Sí | Sí | Credenciales de la cuenta solicitada |
| `me` | No | Propio | Propio | Cuenta del JWT |
| `cases` | No | Propio | Propio | Lista filtrada en origen |
| `case` | No | Propio | Propio | Propiedad del caso |
| `analysis` | No | Propio | Propio | Propiedad del caso asociado |
| `createCase` | No | Propio | Propio | Propietario asignado desde contexto |
| `domainReports` | No | Sí | Sí | Solo resúmenes sin identidad ni texto libre |
| `report` | No | Propio | Sí | Autor o administrador para revisar |
| `pendingReports` | No | No | Sí | Cola administrativa |
| `createReport` | No | Propio | Propio | Autor desde contexto; estado PENDING |
| `reviewReport` | No | No | Sí | Rol vigente, motivo, versión y transición |
| `followedDomains` | No | Propio | Propio | Suscripciones de la cuenta |
| `followDomain` | No | Propio | Propio | Cuenta del contexto |
| `unfollowDomain` | No | Propio | Propio | Solo suscripción propia |
| `notifications` | No | Propio | Propio | Destinatario del contexto |
| `markNotificationRead` | No | Propio | Propio | Destinatario de la notificación |
| `investigation` | No | Propio | Propio | Propiedad del caso asociado |
| `startInvestigation` | No | Propio | Propio | Caso propio |
| `retryInvestigation` | No | Propio | Propio | Trabajo y caso propios |

No se aceptan `userId`, `ownerId`, `subjectId`, `role` u otros identificadores
de autorización como entradas. Un ID de recurso identifica, nunca autoriza.
Aplicar controles también a selecciones anidadas, aliases, lotes y cada operación.
Rechazar lotes HTTP en v1. El servicio valida propiedad antes de leer/mutar;
el BFF aplica autenticación/rol y conserva errores de acceso sin filtrar datos.
Recursos privados ajenos e inexistentes producen el mismo `NOT_FOUND`.

## Errores públicos

Formato GraphQL estándar: `errors[].message` en español,
`errors[].extensions = { code, correlationId, retryable }`, y `path` cuando
corresponda. Sin stack, SQL, host, credenciales, payloads internos o datos ajenos.
`data` puede ser `null` por propagación de campos no nulos; el cliente debe
procesar `errors` incluso con HTTP 200. Fallos de transporte usan HTTP 400 para
JSON/documento inválido, 413 para tamaño y 429 para cuota. Ejecución GraphQL
válida usa HTTP 200, incluidos errores de autenticación/dominio.

| code | Uso | retryable |
| --- | --- | --- |
| `GRAPHQL_PARSE_FAILED` | Documento ilegible | false |
| `GRAPHQL_VALIDATION_FAILED` | Operación/campos fuera del esquema | false |
| `BAD_USER_INPUT` | Formato, límite, cursor o variable inválidos | false |
| `UNAUTHENTICATED` | Sin sesión válida o credenciales incorrectas | false |
| `FORBIDDEN` | Rol insuficiente para operación administrativa | false |
| `NOT_FOUND` | Recurso inexistente o privado ajeno | false |
| `CONFLICT` | Versión, estado o idempotencia incompatible | false |
| `REGISTRATION_REJECTED` | Registro no disponible, sin confirmar correo existente | false |
| `RATE_LIMITED` | Límite temporal; extensión adicional `retryAfterSeconds` | true |
| `SERVICE_UNAVAILABLE` | Servicio/proveedor temporalmente indisponible | true |
| `TIMEOUT` | Deadline interno excedido | true |
| `INTERNAL_ERROR` | Fallo inesperado saneado | false |

Login usa el mismo mensaje para correo desconocido y clave incorrecta.
Registro usa rechazo genérico, con límites de frecuencia contra enumeración.
Tras timeout de una mutación no asumir ausencia de efecto: reconciliar estado.
Solo investigaciones llevan clave de idempotencia en v1; no reintentar
automáticamente creación de casos/reportes ni registro tras fallo ambiguo.

## Límites operativos propuestos

Máximo 64 KiB por solicitud, una operación, profundidad 8, 200 campos expandidos
(contar aliases y fragments; rechazar ciclos), páginas de 100 y presupuesto de
500 nodos de lista por solicitud. Rechazar antes de invocar servicios.
Cuotas compartidas entre réplicas: login/registro 5/minuto por IP y cuenta
normalizada; autenticados 120/minuto por sujeto; investigación 3/minuto y un
trabajo activo por caso. Ajustes requieren medición y documentación.
Deadline total BFF 10 s, gRPC 3 s, AMQP 3 s y aceptación REST 5 s, siempre
acotados por el tiempo restante. Investigar no espera al proveedor para responder.
El estado de implementación está en `authentication.md`: ya se ejecutan JWT,
políticas raíz, credenciales, CORS, tamaño, profundidad, campos y cuotas locales.
Las cuotas distribuidas, presupuestos de listas y controles de recursos de los
servicios siguen siendo obligaciones futuras. No se declaran implementados aquí.
