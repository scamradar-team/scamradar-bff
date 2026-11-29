# Flujos de calidad

`ci.yml` ejecuta dos trabajos independientes en Ubuntu 24.04, con un límite de
20 minutos por trabajo y permiso de lectura del repositorio. Se activa con push,
pull request y ejecución manual.

El trabajo `validation` construye la etapa Docker `validation`, que ejecuta
`npm run validate`: contrato GraphQL, TypeScript, Jest y cobertura global mínima
del 60 % en statements, branches, functions y lines. `runtime` construye la
imagen de ejecución por separado. Ningún trabajo publica imágenes ni despliega.

Las dependencias y comandos se definen en `package.json`, el lockfile y
`Dockerfile`. Los criterios y límites se explican en [calidad](../../docs/quality.md).

## Recorrido integrado

e2e.yml ofrece ejecución manual con Chromium en kind. Clona los seis repositorios y
requiere SCAMRADAR_READ_TOKEN con permiso de lectura sobre los repositorios privados;
no usa claves de un proveedor externo. Descarga kind/kubectl oficiales y verifica SHA-256.
Construye y ejecuta el [perfil descartable](../../deploy/e2e/README.md), conserva solo
resumen, logs saneados y PNG durante siete días, y retira clúster/claves con always().
No publica código ni imágenes. Los workflows unitarios no requieren ese token adicional.
