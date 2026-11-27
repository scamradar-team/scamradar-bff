# Contrato GraphQL

Versión pública: **2.0.0**. Cambia `Notification.domain` de `String!` a `String` para
representar avisos de análisis sin dominio. Los consumidores deben admitir ese valor nulo;
la interfaz actual todavía no consume este tipo. Las demás operaciones conservan su forma.
El contrato por sí solo no acredita la implementación de cada operación. El frontend solo utiliza GraphQL
del BFF; no consulta bases ni transportes internos.

## Organización

`schema/` contiene fragmentos SDL que forman un único esquema; su README enumera
tipos y responsabilidades. `examples/` contiene operaciones, variables y respuestas
ficticias verificadas contra el esquema. `scripts/` en la raíz ensambla el contrato.

## Operaciones iniciales

Todas las operaciones de `Query` y `Mutation` del esquema son iniciales:

| Área | Consultas | Mutaciones |
| --- | --- | --- |
| Acceso | `me` | `register`, `login` |
| Casos y análisis | `cases`, `case`, `analysis` | `createCase` |
| Reportes | `domainReports`, `report`, `pendingReports` | `createReport`, `reviewReport` |
| Seguimiento | `followedDomains`, `notifications` | `followDomain`, `unfollowDomain`, `markNotificationRead` |
| Investigación | `investigation` | `startInvestigation`, `retryInvestigation` |

## Operaciones posteriores, fuera del contrato actual

Renovación/revocación de sesión, recuperación de contraseña, gestión de roles,
edición/eliminación de casos, reglas administrables y paginación avanzada del
historial administrativo requieren un contrato posterior. No tienen campos
reservados ni resolvers simulados. No se incluyen suscripciones GraphQL. La
interfaz web actual no consume `Notification`; la consulta periódica de
`notifications` queda para una integración de interfaz posterior.

## Convenciones

- Endpoint previsto: `POST /graphql`, JSON UTF-8; transporte TLS en despliegue.
- `ID` es opaco, no permite inferir propiedad; longitud de entrada de 1 a 128 caracteres.
- Fechas: cadenas UTC RFC 3339 con sufijo `Z`; no usar la zona local del navegador.
- `PageInput.first`: 1–100, por defecto 20; `after` es cursor opaco de hasta 512 caracteres.
  Orden estable descendente por fecha e identificador. Cursor ligado a usuario,
  operación y filtros; un cursor ajeno o inválido produce `BAD_USER_INPUT`.
- Las listas paginadas contienen `nodes` y `pageInfo`; sin total global ni datos ajenos.
- El dominio es hostname ASCII normalizado: minúsculas, IDNA y sin punto final.
  No admite esquema, puerto, ruta, credenciales ni IP. No se hace resolución DNS.
- URL opcional: HTTP/HTTPS, máximo 2048 caracteres y sin credenciales.
  Solo se almacena/normaliza; nunca se visita. Omitir o enviar `null` significa ausente.
- Campos desconocidos, cadenas vacías tras recorte, límites excedidos y estados
  incompatibles se rechazan. Nunca se trunca silenciosamente.
- Los valores de enum viajan en inglés; los mensajes visibles, en español.
- La puntuación 0–100 es orientativa, no una probabilidad ni certificación.
  Se conserva versión, reglas, pesos, umbrales y evidencias del servicio de análisis.
  Ausencia de reportes o señales no significa seguridad.

Los límites de cadenas y formatos, propiedad y estados requieren validadores
en la futura implementación: el SDL solo verifica estructura y tipos.

## Evolución

Cambios aditivos compatibles incrementan minor; correcciones documentales, patch.
Eliminar/renombrar campos, cambiar nullability, permisos o semántica exige una
versión major y acuerdo con consumidores. Un enum nuevo requiere coordinación
porque clientes exhaustivos pueden fallar. Deprecar antes de retirar.
Las versiones de GraphQL, gRPC, AMQP y eventos evolucionan por separado.

La [matriz de autorización](../docs/authorization.md) y la
[correspondencia interna](../docs/integration.md) forman parte del contrato.

`Notification.domain` es nullable porque `AnalysisCompleted` puede no tener
dominio asociado. El adaptador BFF ofrece las cinco operaciones de seguimiento
de la tabla. El `GetNotification` interno de AMQP no se publica como consulta
GraphQL; `markNotificationRead` conserva el retorno GraphQL `Notification!`
leyendo antes el objeto propio y aplicando después el nuevo `readAt`. La respuesta
AMQP de `MarkNotificationRead` sigue siendo `{ id, readAt }`.

Un ejemplo ficticio de respuesta con `domain: null`, la identidad, variables y
errores del adaptador están en [docs/tracking.md](../docs/tracking.md).
