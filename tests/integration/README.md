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
