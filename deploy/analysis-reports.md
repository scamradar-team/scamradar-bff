# Despliegue de Analysis y Reports

Estos manifiestos describen únicamente los procesos de Analysis y Reports y sus Services
internos en el namespace `scamradar`. Las imágenes `scamradar-analysis:latest` y
`scamradar-reports:latest` son etiquetas de ejemplo: sustituirlas por las referencias del
entorno destino antes de aplicar. No crea el namespace, PostgreSQL, RabbitMQ, políticas de
red ni recursos globales; consulta `postgres-private.md` y `broker.md` para esos componentes.

## Recursos y puertos

| Componente | Manifiestos | Puerto | Acceso |
| --- | --- | --- | --- |
| Analysis | `analysis/deployment.yaml`, `analysis/service.yaml` | gRPC/TCP 50051 | ClusterIP `scamradar-analysis:50051` |
| Reports | `reports/deployment.yaml`, `reports/service.yaml` | gRPC/TCP 8080 | ClusterIP `scamradar-reports:8080` |

Los Services seleccionan los Pods con `app: scamradar-analysis` y `app: scamradar-reports`.
No se declara exposición pública. Las probes TCP confirman únicamente que el listener interno
acepta conexiones; no hacen RPC de salud ni validan autorización.

## Configuración y secretos

Aplicar los ConfigMaps revisados de `analysis/` y `reports/`. Nombres de Secret y claves que
los Deployments leen mediante `envFrom`:

| Secret externo | Claves |
| --- | --- |
| `scamradar-analysis-secrets` | `DATABASE_URL`, `INTERNAL_AUTH_TOKEN`, `RABBITMQ_URL` |
| `scamradar-reports-secrets` | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REPORTS_INTERNAL_TOKEN`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD` |

`DATABASE_URL` apunta a PostgreSQL de Analysis. `RABBITMQ_URL` es una URL AMQP completa
con credenciales y queda en Secret. `INTERNAL_AUTH_TOKEN` valida clientes gRPC de Analysis.
Reports usa `REPORTS_INTERNAL_TOKEN` para validar identidad interna, las claves PostgreSQL
para su base, y usuario/clave RabbitMQ para publicar eventos.

No completar secretos en archivos del repositorio ni aplicar marcadores ficticios. Crear los
Secrets con el gestor del entorno. Si se usa un archivo temporal protegido fuera del repo:

```sh
kubectl create secret generic scamradar-analysis-secrets -n scamradar \
  --from-env-file=/ruta/privada/analysis.env
kubectl create secret generic scamradar-reports-secrets -n scamradar \
  --from-env-file=/ruta/privada/reports.env
```

Los archivos solo contienen las claves listadas en la tabla. Restringir su acceso y eliminarlos
según el procedimiento del entorno. Los ConfigMaps de ejemplo contienen destinos/topología
no sensibles que deben alinearse con Services externos de PostgreSQL y RabbitMQ.

## Orden de aplicación

Crear primero el namespace, ConfigMaps, Secrets y Services externos de las bases y del broker.
Después aplicar los Jobs de migración y esperar su condición `Complete`; Reports necesita su Job
antes de iniciar el Deployment. Analysis ejecuta además `alembic upgrade head` en la entrada
de su imagen antes de abrir gRPC; su startup probe espera hasta cinco minutos a que ese paso
termine y el puerto aparezca.

```sh
kubectl apply -f deploy/analysis/configmap.example.yaml
kubectl apply -f deploy/reports/configmap.example.yaml
kubectl apply -f deploy/analysis/service.yaml
kubectl apply -f deploy/reports/service.yaml
kubectl apply -f deploy/migrations/analysis-migrate.yaml
kubectl wait --for=condition=complete --timeout=5m -n scamradar job/analysis-migrate
kubectl apply -f deploy/migrations/reports-migrate.yaml
kubectl wait --for=condition=complete --timeout=5m -n scamradar job/reports-migrate
kubectl apply -f deploy/analysis/deployment.yaml
kubectl apply -f deploy/reports/deployment.yaml
```

El Job `analysis-migrate` y el arranque de la imagen pueden ejecutar `alembic upgrade head`
consecutivamente; la segunda ejecución deja el esquema actualizado. Informar fallos de los
Jobs antes de iniciar el tráfico. El init container de Reports solo espera que PostgreSQL
acepte conexiones, no sustituye su migración EF Core. Las probes actuales son de socket TCP y
no certifican disponibilidad de la base, broker o dependencias externas.

Detalles por aplicación: [`analysis/README.md`](analysis/README.md) y
[`reports/README.md`](reports/README.md). Esta guía no consolida el Compose integral, el broker,
PostgreSQL ni otros servicios de la aplicación.
