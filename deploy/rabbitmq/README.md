# RabbitMQ en Kubernetes

- `rabbitmq.yaml`: PVC `rabbitmq-data` (1 GiB), StatefulSet de un nodo `rabbitmq:4.1-alpine` con
  datos en `/var/lib/rabbitmq`, Service ClusterIP `rabbitmq:5672` y NetworkPolicy que solo admite
  AMQP desde los pods `scamradar-bff`/`bff`, `scamradar-tracking`, `scamradar-analysis` y
  `scamradar-reports`. Sin consola de administración ni exposición pública.
- `definitions.py` y `20-definitions.conf`: usuarios por servicio y su carga al arrancar.
- `secrets.example.yaml`: plantilla del Secret `scamradar-rabbitmq-secrets`
  (`RABBITMQ_DEFAULT_USER`, `RABBITMQ_DEFAULT_PASS`). No aplicar con marcadores.

El nombre `rabbitmq` coincide con lo que esperan los ConfigMaps de analysis y reports. Al ser
StatefulSet, el pod conserva el nombre `rabbitmq-0` y por lo tanto su base de datos de nodo, colas
quorum y mensajes persistentes tras un reinicio. Tracking declara exchanges, colas y bindings.

Probes: `startupProbe` espera hasta 5 minutos el puerto AMQP; readiness usa
`check_port_connectivity` y liveness `ping`. El CNI debe implementar NetworkPolicy.

## Usuarios por servicio

Cada servicio se conecta con su propio usuario y permisos mínimos sobre el vhost `/`. Los
genera `definitions.py` y RabbitMQ los importa al arrancar mediante `load_definitions`
(`20-definitions.conf`). El archivo de definiciones solo guarda hashes salados
(`rabbit_password_hashing_sha256`), nunca claves en texto plano.

| Usuario | configure | write | read | Motivo |
| --- | --- | --- | --- | --- |
| `analysis` | `scamradar.events` | `scamradar.events` | — | Declara y publica `AnalysisCompleted`. |
| `reports` | `scamradar.events` | `scamradar.events` | — | Declara y publica `ReportValidated`. |
| `bff` | `amq.gen-*` | `scamradar.rpc` | `amq.gen-*` | Publica peticiones y lee su cola de respuesta exclusiva. |
| `tracking` | exchanges `scamradar.*` y colas `tracking.*` | colas `tracking.*`, `amq.default` | colas `tracking.*`, exchanges `scamradar.*` | Declara la topología, consume y responde por `reply_to`. |
| `scamradar` | todo | todo | todo | Solo operación y diagnóstico (`deploy/checks`); ningún servicio la usa. |

Dónde recibe cada servicio su credencial:

| Entorno | analysis | reports | tracking | BFF |
| --- | --- | --- | --- | --- |
| Compose | `ANALYSIS_RABBITMQ_PASSWORD` | `REPORTS_RABBITMQ_PASSWORD` | `TRACKING_RABBITMQ_PASSWORD` | `BFF_RABBITMQ_PASSWORD` |
| Kubernetes | `scamradar-analysis-secrets/RABBITMQ_URL` | `scamradar-reports-secrets/RABBITMQ_USER, RABBITMQ_PASSWORD` | `scamradar-tracking-broker/RABBITMQ_URL` | `scamradar-bff-secrets/TRACKING_AMQP_URL` |

### `definitions.py`

- `hash_password(password, salt=None)`: hash compatible con RabbitMQ (sal de 4 bytes + SHA-256, en base64).
- `build_definitions(admin_user, admin_password, service_passwords)`: devuelve usuarios, vhost y
  permisos; exige una clave distinta de al menos 12 caracteres por usuario.
- CLI: `python3 deploy/rabbitmq/definitions.py --env-file <privado> --output <ruta fuera del repo>`.
  El archivo queda con permisos 0644 porque lo lee el usuario del contenedor; solo contiene hashes.

En kind, `kind/credentials.py` genera claves aleatorias por servicio y el Secret
`scamradar-rabbitmq-definitions`, que el StatefulSet monta en `/etc/rabbitmq`.

Un broker con datos previos conserva los usuarios que ya tenía (por ejemplo, la cuenta compartida
anterior): las definiciones agregan o actualizan usuarios, no los borran. Para partir limpio,
recrear el volumen `rabbitmq-data` o eliminar el usuario sobrante con `rabbitmqctl delete_user`.
Un estado kind creado antes de este cambio no tiene `rabbitmq-definitions.json` y se rechaza para
no rotar claves parcialmente: recrear el entorno con `manage.py down --delete-data`.

## Aplicación

```sh
kubectl create secret generic scamradar-rabbitmq-secrets -n scamradar --from-env-file=/ruta/privada/rabbitmq.env
kubectl create secret generic scamradar-rabbitmq-definitions -n scamradar \
  --from-file=definitions.json=/ruta/privada/rabbitmq-definitions.json \
  --from-file=20-definitions.conf=deploy/rabbitmq/20-definitions.conf
kubectl apply -f deploy/rabbitmq/rabbitmq.yaml
kubectl rollout status statefulset/rabbitmq -n scamradar --timeout=5m
```

Aplicar antes que tracking, analysis y reports.
