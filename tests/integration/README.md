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
