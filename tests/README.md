# Pruebas del contrato

Ejecutar `npm run validate` con Node.js 24 o construir el target `validation`
del Dockerfile. No se requieren servicios ni credenciales.

- `schema.test.cjs`: valida SDL y composición determinista; prueba directorios
  vacíos, sintaxis inválida, tipos inexistentes y uso inválido de tipos. `fixture(files)`
  crea fragmentos temporales por nombre/contenido y retorna su directorio; el
  teardown elimina únicamente esos directorios. Comprueba política por operación,
  correspondencia documental, ausencia de identidad cliente en entradas, proyección
  pública de reportes y rechazo de campos/decisiones no permitidos. Ejecuta además
  la entrada CLI y compara el artefacto generado, incluidas las directivas.
- `examples.test.cjs`: carga operaciones y JSON de `contracts/examples`, exige
  cobertura de cada campo raíz, valida documentos y coerción de variables con
  `graphql`; ejecuta selecciones con respuestas fijas para comprobar forma,
  nullability y enums. Incluye entradas inválidas, respuestas incorrectas y errores.

Los callbacks de Jest reciben fixtures o casos parametrizados y verifican
aserciones; no son implementaciones de resolvers de negocio. No demuestran que
un servidor autorice correctamente ni que exista conexión gRPC/AMQP/REST/MCP.
Los límites de longitud, formato, cuota, propiedad, transiciones e idempotencia
necesitarán pruebas de implementación al construir los componentes correspondientes.

Se exige al menos 60 % de cobertura de todos los scripts propios, incluidos el
cargador y la entrada CLI. El esquema declarativo y la documentación no se cuentan
como código para elevar el porcentaje. No se excluye lógica propia del cálculo.
