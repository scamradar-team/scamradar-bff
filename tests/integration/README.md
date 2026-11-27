# Integración con cuentas reales

`accounts-real.int-spec.ts` se ejecuta aparte de los tests unitarios, mediante
`npm run test:accounts-real`. Requiere el BFF, analysis y PostgreSQL del entorno
aislado de `compose.accounts-test.yaml`; no utiliza gateways o servidores dobles.

`query(document,variables?,token?,headers?)` hace POST al BFF, retorna JSON y aplica
timeout de 5 segundos. beforeAll espera la disponibilidad real de HTTP/gRPC con
deadline y sin consumir intentos públicos de login. afterAll cierra los canales.
Las pruebas crean dos cuentas temporales y verifican el recorrido de acceso,
tokens inválidos/vencidos, rol insuficiente, credencial interna incorrecta y
aislamiento entre sujetos. Se emplea la clave temporal de JWT para construir un
token vencido de prueba; no se crea ni interpreta JWT en el frontend.

Variables exclusivas de prueba: BFF_TEST_URL, TEST_JWT_SECRET, TEST_INTERNAL_TOKEN
y ACCOUNTS_TEST_TARGET. Son inyectadas por Compose, no tienen valores productivos
ni se escriben en logs. El descriptor está en contracts/grpc, con revisión de origen.
No se evalúan casos, otros servicios ni despliegue TLS. Ver docs/accounts-verification.md.

## Casos privados reales

`cases-real.int-spec.ts`: suite independiente de 6 pruebas, ejecutada mediante
npm run test:cases-real y compose.cases-test.yaml. query(document,variables?,
authorization?,headers?) retorna JSON de GraphQL con timeout. beforeAll espera
HTTP/gRPC y registra dos cuentas temporales; afterAll cierra el cliente de cuentas.
Comprueba persistencia, recuperación del mismo análisis, aislamiento, cabeceras
falsificadas, cero/LOW, URL ausente, entradas inválidas y rechazo de JWT inválido.
Reutiliza las variables de prueba anteriores; no usa dobles. Ver docs/cases.md.

## Coordinación de servicios reales

- `services-real.int-spec.ts`: registra dos cuentas, crea un caso, consulta antecedentes,
  acepta una investigación por REST y recupera RUNNING/COMPLETED/FAILED por GraphQL/gRPC.
  Comprueba propiedad, informe persistido, fechas estables y reintento idempotente; un fallo
  controlado del proveedor no impide consultar el análisis por reglas.
- `service-helpers.ts`: query(document,variables,token) realiza HTTP con timeout;
  register() crea una sesión temporal; waitReady() espera al BFF y waitJob(id,token,status)
  consulta estados con plazo acotado. jobFields es la selección pública del informe.
- `investigator_app.py`: arranca la aplicación real del proveedor con PolicyProvider,
  un modelo simulado identificado. control_provider() lee marcadores temporales para
  pausar o fallar el modelo. No sustituye gateways, servidor MCP ni persistencia.
- `Reports.Dockerfile`: compila el servicio real de reportes; ejecuta --migrate-only contra
  PostgreSQL antes de iniciar la API. No necesita credenciales durante la compilación.

Ejecutar npm run test:services-real con compose.services-test.yaml. TEST_CONTROL_PATH apunta
al directorio temporal compartido con checks; se monta de solo lectura en investigador.
BFF_TEST_URL y las credenciales de prueba se inyectan por Compose. La red es interna, las
bases son efímeras y el proveedor simulado no consume cuota. Ver docs/service-verification.md.

## Seguimiento por AMQP

- `tracking-real.int-spec.ts`: comprueba las cinco operaciones GraphQL con RabbitMQ,
  Tracking y PostgreSQL reales; verifica paginación, duplicados y aislamiento entre usuarios.
- `tracking-timeout.int-spec.ts`: observa una petición en la cola durable sin consumidor
  y comprueba su vencimiento como `TIMEOUT`.
- `tracking-helpers.ts`: `startBff(timeoutMs)` crea la aplicación y retorna consultas,
  firma de tokens temporales y cierre; `testIdentity(id?)` crea sujetos de prueba.
  `waitForTrackingConsumer(timeoutMs)` espera el arranque; `publishAnalysisEvent(subjectId,domain)`
  publica eventos sintéticos confirmados; `waitForValue(read,ready,timeoutMs)` espera resultados;
  `openRpcQueueInspector()` permite consultar estadísticas y cerrar el canal.

Solo el gateway de cuentas es un doble explícito: la autenticación JWT y todo el recorrido
AMQP/persistencia son reales. No se ejecuta el productor de análisis. Comandos y variables
en [tests/tracking/README.md](../tracking/README.md).
