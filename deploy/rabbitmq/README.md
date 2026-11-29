# RabbitMQ en Kubernetes

- `rabbitmq.yaml`: PVC `rabbitmq-data` (1 GiB), StatefulSet de un nodo `rabbitmq:4.1-alpine` con
  datos en `/var/lib/rabbitmq`, Service ClusterIP `rabbitmq:5672` y NetworkPolicy que solo admite
  AMQP desde los pods `scamradar-bff`/`bff`, `scamradar-tracking`, `scamradar-analysis` y
  `scamradar-reports`. Sin consola de administración ni exposición pública.
- `secrets.example.yaml`: plantilla del Secret `scamradar-rabbitmq-secrets`
  (`RABBITMQ_DEFAULT_USER`, `RABBITMQ_DEFAULT_PASS`). No aplicar con marcadores.

El nombre `rabbitmq` coincide con lo que esperan los ConfigMaps de analysis y reports. Al ser
StatefulSet, el pod conserva el nombre `rabbitmq-0` y por lo tanto su base de datos de nodo, colas
quorum y mensajes persistentes tras un reinicio. Tracking declara exchanges, colas y bindings.

Probes: `startupProbe` espera hasta 5 minutos el puerto AMQP; readiness usa
`check_port_connectivity` y liveness `ping`. El CNI debe implementar NetworkPolicy.

## Credenciales compartidas

Todos los servicios usan el usuario del broker; cada uno lo recibe en su propio Secret:

| Secret | Clave | Valor |
| --- | --- | --- |
| `scamradar-analysis-secrets` | `RABBITMQ_URL` | `amqp://<usuario>:<clave>@rabbitmq:5672/%2F` |
| `scamradar-reports-secrets` | `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | usuario y clave |
| `scamradar-tracking-broker` | `RABBITMQ_URL` | `amqp://<usuario>:<clave>@rabbitmq:5672` |
| Secret del BFF (SR-T019) | `TRACKING_AMQP_URL` | igual que tracking |

Pendiente: usuarios separados por servicio con permisos mínimos (solo el BFF publica en
`scamradar.rpc`; solo analysis y reports en `scamradar.events`).

## Aplicación

```sh
kubectl create secret generic scamradar-rabbitmq-secrets -n scamradar --from-env-file=/ruta/privada/rabbitmq.env
kubectl apply -f deploy/rabbitmq/rabbitmq.yaml
kubectl rollout status statefulset/rabbitmq -n scamradar --timeout=5m
```

Aplicar antes que tracking, analysis y reports.
