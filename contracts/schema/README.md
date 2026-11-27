# Fragmentos del esquema GraphQL

Todos los `.graphql` de esta carpeta se cargan por nombre ordenado y se validan
como un único esquema. No contienen resolvers ni reglas de riesgo ejecutables.

| Archivo | Tipos y responsabilidad |
| --- | --- |
| `common.graphql` | `Role`, `AccessLevel`, `@access`, paginación y raíz explícita. La directiva declara la política de cada operación; no la ejecuta. |
| `access.graphql` | Entradas de credenciales, `Account`, `SessionPayload`; sesión devuelta por cuentas y firmada por el BFF. |
| `cases.graphql` | Entrada de oferta, caso privado, estado, análisis y evidencias; depende de paginación común. |
| `reports.graphql` | Creación, revisión, estados e historial de reportes; detalles públicos limitados, sin identidad del denunciante. |
| `tracking.graphql` | Suscripciones privadas y notificaciones; depende de paginación común. `Notification.domain` es nullable porque `AnalysisCompleted` puede no traer dominio; `type` y `caseId` no forman parte del tipo GraphQL actual. |
| `investigations.graphql` | Trabajo asíncrono e informe con evidencias identificadas; depende del caso autorizado. |
| `operations.graphql` | `Query` y `Mutation`, con tipos anteriores y política explícita por campo. |

Los argumentos `input`, `id`, `caseId`, `domain` y `page` están tipados en el
SDL. Los retornos no nulos son datos obligatorios de una respuesta exitosa;
un error de dominio se representa con `errors[].extensions`, no con éxito vacío.
Las restricciones de formato y tamaño están en `contracts/README.md` y en las
descripciones de entrada; deben implementarse en el límite de entrada futuro.

Los campos de seguimiento se enrutan desde `operations.graphql` a `TrackingOperations`.
`GetNotification` es una operación privada del contrato AMQP interno y no se publica como
campo GraphQL. El módulo y su composición están en [`docs/tracking.md`](../../docs/tracking.md).
