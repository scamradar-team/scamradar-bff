# Calidad automatizada · SR-T020

El flujo [ci.yml](../.github/workflows/ci.yml) valida cada push y pull request,
y permite ejecución manual. Sus trabajos independientes usan Ubuntu 24.04,
permiso `contents: read` y un máximo de 20 minutos. No publica ni despliega.

## Contrato, compilación y pruebas

La etapa `validation` del `Dockerfile` ejecuta `npm run validate`, definido en
`package.json`. Compone el contrato GraphQL, compila TypeScript y ejecuta Jest.
La cobertura incluye `scripts/*.cjs` y `src/**/*.ts`, con mínimo global del 60 %
para statements, branches, functions y lines. Una prueba fallida, un error de
compilación o un incumplimiento de cobertura termina el trabajo con error.

```bash
docker build --target validation -t scamradar-bff:validation .
docker build --target runtime -t scamradar-bff:runtime .
```

La etapa `runtime` verifica por separado que la imagen de ejecución pueda
construirse con dependencias de producción y usuario sin privilegios. Construir
la imagen no demuestra que los servicios externos estén disponibles.

## Alcance de la evidencia

Jest incluye pruebas con dobles identificados para aislar contratos y errores.
Esas pruebas no acreditan conexiones reales, persistencia ni despliegue. Las
pruebas `tests/integration/*.int-spec.ts` requieren servicios reales y se
ejecutan mediante los entornos documentados en los documentos de verificación.
El recorrido completo con servicios reales corresponde a la verificación
separada del entorno kind; no forma parte de estos dos trabajos de CI.

## Comprobaciones negativas

Para verificar el rechazo de cobertura, se puede ejecutar Jest en un contenedor
temporal de validación con `--coverageThreshold` global en 100 para las cuatro
métricas. Para verificar el rechazo de pruebas, se puede montar un archivo
temporal `*.test.cjs` con una aserción fallida dentro de `tests/` del contenedor.
Ambas comprobaciones deben devolver código distinto de cero, sin modificar
los umbrales, pruebas ni fuentes versionados. No requieren credenciales.

## Verificación local del 29 de noviembre de 2026

Ambas etapas Docker se construyeron correctamente. La validación aprobó 24
suites y 344 pruebas. Cobertura global: statements 93,48 %, branches 92,83 %,
functions 90,17 % y lines 96,65 %. Esta evidencia corresponde al árbol local;
el flujo remoto de GitHub Actions debe comprobarse al publicar la rama.

En contenedores desechables de la misma imagen de validación, elevar los cuatro
umbrales a 100 devolvió código 1. Añadir una prueba temporal con `expect(true)`
y `toBe(false)` también devolvió código 1. La prueba temporal solo existió en
el contenedor eliminado al terminar; no se modificó la suite del repositorio.

El recorrido integrado está documentado en la [guía E2E](../deploy/e2e/README.md)
y sus [resultados](../deploy/e2e/verification.md).
