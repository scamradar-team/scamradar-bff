# ScamRadar BFF

API Gateway y BFF desarrollado con NestJS y TypeScript.

Expone GraphQL al frontend y coordina los servicios mediante gRPC, RabbitMQ y REST. Gestiona la autenticación de entrada y contiene la configuración común de despliegue.

Estado: contratos de entrada definidos; servidor e integraciones todavía no implementados.

## Contrato de entrada

- [Contrato GraphQL v1](contracts/README.md): esquema modular, operaciones y ejemplos.
- [Autorización](docs/authorization.md): identidad interna, propiedad y matriz de permisos.
- [Integración propuesta](docs/integration.md): correspondencia con servicios y versiones.
- [Responsabilidades](docs/README.md): alcance y límites de esta entrega.
- [Pruebas](tests/README.md): validación estática y ejemplos; no acreditan integraciones.

Validación reproducible preferida: `docker build --target validation -t scamradar-bff-contracts .`.
Alternativa local con Node.js 24: `npm ci && npm test`.
`npm run schema:build` genera `dist/schema.graphql`; el archivo generado no se versiona.
No hay aplicación que arrancar ni endpoint GraphQL disponible en esta entrega.

`package.json` define las tareas y dependencias de validación; `package-lock.json`
fija sus versiones. `Dockerfile` ejecuta la misma validación sin abrir puertos.
Se conserva la licencia MIT y los avisos existentes.
