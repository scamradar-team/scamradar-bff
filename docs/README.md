# Responsabilidades y alcance

Esta entrega define contratos; no implementa NestJS, autenticación, guards,
resolvers, persistencia, puntuación, moderación ni servidores de otros repositorios.
La directiva `@access` es metadato declarativo: no protege un servidor por sí sola.
No desplegar este esquema como API sin implementar y probar sus controles.

- `authorization.md`: parámetros de identidad, límites de entrada, errores y matriz
  usuario/administrador para cada operación.
- `integration.md`: operaciones internas propuestas, campos mínimos, versiones,
  estados, idempotencia y acuerdos pendientes con B/C.

El BFF adapta datos, verifica JWT, aplica autorización de entrada y delega.
Analysis administra cuentas, casos, reglas e investigaciones persistidas.
Reports administra reportes y sus revisiones. Tracking administra seguimientos,
notificaciones y deduplicación. Investigator ejecuta trabajos y usa MCP real.
Web consume exclusivamente este contrato. No se modificó ningún otro repositorio.

## Verificación y entrega a consumidores

`npm run validate` compone el SDL, valida todas las operaciones de ejemplo,
coerciona sus variables, comprueba respuestas ficticias y detecta omisiones de
política o entradas de propietario/rol. Las pruebas no verifican seguridad de un
servidor inexistente, algoritmos de riesgo ni integración entre servicios.
La cobertura corresponde a todos los scripts propios; SDL y documentación
se verifican con aserciones, no se computan como lógica ejecutable.

El artefacto compartible es `dist/schema.graphql`, generado localmente, junto con
`contracts/` y esta documentación. No se ha publicado ni enviado a terceros.
Antes de implementar adaptadores se deben resolver los acuerdos enumerados en
`integration.md`; no constituyen bloqueos para validar este contrato de entrada.

## Dependencias de validación

La inspección de `npm audit` del 6 de noviembre de 2026 señala alertas bajas y
moderadas en dependencias transitivas de Jest, incluidas `deepmerge`, `glob` y
`minimatch`, aun usando Jest 30.5.2. No hay dependencias de producción en esta
entrega. No se fuerzan versiones major transitivas incompatibles para ocultar
las alertas. Repetir la auditoría y actualizar el árbol compatible antes de
incorporar un servidor o procesar documentos externos; los fixtures son locales.
