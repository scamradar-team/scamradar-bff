# Puerto consumidor de cuentas

`AccountsGateway` es una interfaz interna del BFF, no un servidor de cuentas.
El adaptador consume el contrato del PR #3 de analysis, commit
`327d29efed4264a1268229b093730c273cca71e1`, copiado sin cambios en
`contracts/grpc/analysis.proto`. Sin configuración usa UnavailableAccountsGateway,
que falla explícitamente sin generar cuentas, hashes o sesiones simuladas.

## Expectativa del adaptador

El cliente carga `ACCOUNTS_PROTO_PATH` con proto-loader y busca el servicio cuyo
nombre completo indique `ACCOUNTS_GRPC_SERVICE`: por defecto
`scamradar.analysis.v1.AccountService`. Se consumen estos métodos unarios:

| Método | Petición consumidora | Respuesta consumidora |
| --- | --- | --- |
| `Register` | email, password | Account directo: id, email, full_name, role |
| `Authenticate` | email, password | Account directo |
| `GetAccount` | account_id del sujeto verificado | Account directo |

Los nombres snake_case se convierten con keepCase=false. Se habilitan valores
predeterminados para conservar USER=0 incluso cuando protobuf lo omite del wire.
El BFF proyecta id/email/role. Register omite full_name: analysis asigna el valor
por defecto a partir del correo. No se añaden campos al registro GraphQL.
ANALYST/REVIEWER se rechazan; no se convierten a ADMIN.

## Canal interno

| Variable | Uso |
| --- | --- |
| `ACCOUNTS_PROTO_PATH` | `/app/contracts/grpc/analysis.proto` o una copia externa equivalente. |
| `ACCOUNTS_GRPC_SERVICE` | Nombre completo de servicio; sin punto inicial. |
| `ACCOUNTS_GRPC_TARGET` | Destino host:puerto de cuentas. |
| `ACCOUNTS_INTERNAL_TOKEN` | Credencial interna de al menos 32 caracteres, exclusiva del BFF. |
| `ACCOUNTS_CA_PATH` | CA para TLS, verificación de certificado y nombre de servidor. |
| `ACCOUNTS_ALLOW_INSECURE` | false por defecto; true solo para pruebas/desarrollo aislado. |
| `ACCOUNTS_CONTRACT_DIR` | Carpeta local montada por Compose en `/run/accounts`, solo lectura. |
| `ACCOUNTS_TLS_DIR` | Carpeta local montada por Compose en `/run/tls`, solo lectura. |

Para activar la conexión se necesitan ruta, destino, credencial y CA, o excepción
explícita de desarrollo sin TLS. Producción rechaza esa excepción. Si el contrato
o la CA son inválidos, el arranque falla con mensaje saneado.

Metadata enviada: x-internal-token con la credencial de servicio, sin prefijo Bearer,
x-correlation-id y, para llamadas privadas, x-scamradar-identity serializada desde
el JWT verificado. Nunca se reenvían cabeceras de identidad del navegador ni su JWT.
Analysis valida x-internal-token antes de invocar cuentas. GetAccount recibe el ID
del JWT verificado y el BFF comprueba que la cuenta devuelta coincida con ese sujeto.
El servidor revisado escucha sin TLS: solo se probó en una red Docker aislada con
excepción explícita. Producción sigue exigiendo TLS, sin rebajar ese control.

Cada llamada tiene deadline máximo de 3 segundos, acotado al presupuesto restante
de 10 segundos. No hay reintentos. Errores desconocidos se convierten a INTERNAL_ERROR;
credenciales de login rechazadas y cuenta desconocida producen UNAUTHENTICATED.
Registro duplicado produce REGISTRATION_REJECTED; no se expone la razón interna.

Los dobles unitarios usan el mismo contrato consumidor. La verificación real usa
`compose.accounts-test.yaml`: BFF, analysis del commit indicado y PostgreSQL temporal,
sin publicar puertos. Ver `docs/accounts-verification.md`.
