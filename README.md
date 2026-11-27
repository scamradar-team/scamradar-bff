# ScamRadar BFF

API Gateway y BFF desarrollado con NestJS y TypeScript.

Expone GraphQL al frontend y coordina los servicios mediante gRPC, RabbitMQ y REST. Gestiona la autenticación de entrada y contiene la configuración común de despliegue.

Estado: servidor de entrada, JWT y políticas de acceso implementados y verificados
contra los servicios reales AccountService y Cases de analysis en Docker con datos de prueba.

## Contrato de entrada

- [Contrato GraphQL v1](contracts/README.md): esquema modular, operaciones y ejemplos.
- [Autorización](docs/authorization.md): identidad interna, propiedad y matriz de permisos.
- [Integración propuesta](docs/integration.md): correspondencia con servicios y versiones.
- [Responsabilidades](docs/README.md): alcance y límites de esta entrega.
- [Autenticación y configuración](docs/authentication.md): ejecución de SR-T007 y límites comprobados.
- [Puerto de cuentas](docs/accounts-gateway.md): adaptador al contrato integrado de analysis.
- [Verificación real](docs/accounts-verification.md): reproducción del recorrido con PostgreSQL.
- [Casos y operaciones consumidas](docs/cases.md): cliente Cases, flujo Apollo y verificación reproducible.
- [Pruebas](tests/README.md): contrato, HTTP y gRPC con dobles identificados.

Validación reproducible: `docker build --target validation -t scamradar-bff-validation .`.
Alternativa local con Node.js 24: `npm ci && npm run validate`.
`npm run schema:build` genera `dist/schema.graphql`; el archivo generado no se versiona.

## Arranque con Docker

Copiar `.env.example` a `.env`, generar una clave con `openssl rand -hex 32` y
guardarla solo en `JWT_SECRET`. Nunca compartirla ni incluirla en el repositorio.

```bash
docker compose up --build -d
```

Endpoint: `POST http://localhost:3000/graphql`. El puerto se publica solo en localhost.
Si 3000 está ocupado, cambiar `BFF_HTTP_PORT` en `.env` y usar ese puerto en la
URL GraphQL del frontend. El puerto interno del contenedor permanece en 3000.
`docker compose down` detiene el servicio. Sin configuración de cuentas, el BFF
arranca, pero registro/inicio devuelven `SERVICE_UNAVAILABLE`; no hay cuentas ficticias.
Los detalles para montar el contrato externo y TLS están en `docs/accounts-gateway.md`.
El contrato integrado ya se incluye en `/app/contracts/grpc/analysis.proto`.
El cliente Cases reutiliza ese destino, credencial y transporte. Su descriptor
se incluye en `/app/contracts/grpc/cases.proto`. Ver `docs/cases.md` para el recorrido web.

En desarrollo local sin contenedores: `npm run build` y
`node --env-file=.env dist/server/main.js`. En producción terminar TLS en el
ingreso, definir orígenes HTTPS y configurar TLS/credencial interna para cuentas.

`src/` contiene el servidor y está documentado en [su índice](src/README.md).
`package.json` define tareas y dependencias; `package-lock.json` fija las versiones.
`tsconfig.json` activa tipado estricto y compila a `dist/server`.
`Dockerfile` separa construcción, validación y ejecución sin usuario root.
`compose.yaml` arranca únicamente el BFF, con montajes de solo lectura y sin bases.
`compose.accounts-test.yaml` levanta únicamente el entorno aislado de verificación;
no sustituye el despliegue compartido ni publica bases o gRPC al host.
`compose.cases-test.yaml` verifica creación y consulta real;
`compose.cases-browser.yaml` añade web y puertos locales para el recorrido de navegador.
`.env.example` enumera variables; no contiene credenciales utilizables.
Se conserva la licencia MIT y los avisos existentes.

## Coordinación de servicios · SR-T014

El BFF consulta casos, evidencias, antecedentes e investigaciones persistidas mediante
gRPC y acepta investigaciones/reintentos mediante REST. Propaga identidad verificada,
limita tiempos y sanea errores de los servicios.

- [Mapa de conexiones](docs/services.md): operaciones, variables y errores.
- [Compatibilidad](docs/service-contract-gaps.md): contratos disponibles y puntos de extensión.
- [Verificación](docs/service-verification.md): pruebas Docker con servicios reales y
  smoke mínimo en kind, reproducibles con datos temporales.

compose.services-test.yaml prepara un entorno aislado con bases efímeras y proveedor
simulado identificado. deploy/smoke contiene los manifiestos de la prueba mínima.
La configuración normal de compose.yaml transmite REPORTS_* e INVESTIGATOR_*.

## Seguimiento y avisos · SR-T018

El BFF consulta a tracking por RabbitMQ (petición/respuesta) para seguir dominios, listar
avisos y marcarlos como leídos, con la identidad del JWT verificado.

- [Seguimiento y avisos](docs/tracking.md): operaciones, errores, configuración y frecuencia de consulta sugerida.
