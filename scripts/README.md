# Validación y composición

- `schema.cjs`: `loadSchema(directory?)` lee los fragmentos `.graphql` ordenados,
  construye y valida el esquema con `graphql`. Retorna `{source, schema}` o lanza
  error ante SDL inválido, carpeta vacía o lectura fallida. El directorio por
  defecto es `contracts/schema`. No accede a red ni a datos de usuarios.
- `build-schema.cjs`: entrada CLI sin argumentos, usa `loadSchema`, crea `dist`
  y escribe el SDL compuesto en `dist/schema.graphql`. Falla con salida no cero
  si el contrato es inválido. Usa únicamente módulos de Node y el cargador.

`npm run schema:build` ejecuta la composición; `npm test` prueba el cargador,
políticas declaradas y ejemplos. `dist` es un artefacto generado descartable.
