# Responsabilidades y alcance

- [`quality.md`](quality.md): pipeline de calidad, comandos Docker, cobertura y alcance de la evidencia.

El BFF implementa el servidor NestJS/Apollo de acceso y ejecuta las políticas de
la directiva `@access` en cada campo raíz. La directiva aislada continúa siendo
metadato, no un mecanismo de seguridad fuera de este servidor.
No implementa cuentas, hashes, persistencia, puntuación o moderación de reportes.

- `authorization.md`: parámetros de identidad, límites de entrada, errores y matriz
  usuario/administrador para cada operación.
- `integration.md`: operaciones internas propuestas, campos mínimos, versiones,
  estados, idempotencia y definiciones pendientes de integración.
- `authentication.md`: flujo ejecutable, configuración, cuotas y estado de SR-T007.
- `accounts-gateway.md`: puerto consumidor de cuentas y límites de la evidencia gRPC.
- `accounts-verification.md`: prueba reproducible con el proveedor real y PostgreSQL.
- `cases.md`: operaciones consumidas, cliente Cases y recorrido real de creación/consulta.
- `reports-workflow.md`: alta, detalle privado, pendientes y moderación delegados al servicio Reports.
- `history-reports-verification.md`: prueba Docker de historial, propiedad y moderación con servicios reales.
- [`tracking.md`](tracking.md): operaciones GraphQL de seguimiento, identidad, transporte AMQP, configuración y límites del adaptador.

El BFF adapta datos, verifica JWT, aplica autorización de entrada y delega.
Analysis administra cuentas, casos, reglas e investigaciones persistidas.
Reports administra reportes y sus revisiones. Tracking administra seguimientos,
notificaciones y deduplicación. Investigator ejecuta trabajos y usa MCP real.
Web consume exclusivamente este contrato. La rama actual expone operaciones GraphQL de
seguimiento; todavía no hay un consumidor web de `Notification`.

## Verificación y entrega a consumidores

`npm run validate` compone el SDL, valida todas las operaciones de ejemplo,
coerciona sus variables, comprueba respuestas ficticias y detecta omisiones de
política o entradas de propietario/rol. Además compila el servidor y prueba JWT,
autorización, HTTP y comunicación gRPC con un doble de cuentas.
La suite separada `test:accounts-real` verifica el proveedor de cuentas integrado
en analysis y PostgreSQL, con datos temporales. No verifica algoritmos de riesgo.
La cobertura corresponde a todos los scripts y archivos TypeScript propios; SDL y documentación
se verifican con aserciones, no se computan como lógica ejecutable.

El artefacto compartible es `dist/schema.graphql`, generado localmente, junto con
`contracts/` y esta documentación. No se ha publicado ni enviado a terceros.
Para los adaptadores todavía pendientes se deben resolver los acuerdos enumerados en
`integration.md`; no constituyen bloqueos para validar este contrato de entrada.

## Dependencias

NestJS 11 mantiene compatibilidad CommonJS con el proyecto. Apollo 5 y GraphQL 16
ejecutan el SDL existente. El lockfile fija las versiones. Los overrides de
`@graphql-tools/utils` 12.0.2 y `multer` 2.5.0 incorporan correcciones de seguridad
en dependencias transitivas; el servidor no habilita cargas de archivos.
Repetir `npm audit --omit=dev` y `npm audit` para distinguir ejecución y pruebas.

- services.md: mapa vigente de conexiones, configuración y errores de SR-T014.
- service-contract-gaps.md: correspondencia de contratos de investigación, antecedentes,
  flujo privado de reportes e historial; no implementa servidores externos.
- service-verification.md: Docker, fuentes fijadas y primer smoke mínimo en kind.
