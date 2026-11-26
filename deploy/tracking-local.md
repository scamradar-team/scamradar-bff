# Seguimiento y base local compartida

`compose.tracking.yaml` agrega `postgres-tracking` y `tracking` a `compose.broker.yaml`.
Usa credenciales exclusivas de su PostgreSQL, volumen `tracking-postgres-data`, healthcheck
y red interna sin puertos publicados. Tracking aplica sus migraciones Prisma antes de iniciar.

Preparar un archivo privado fuera del repositorio, con permisos `0600`, y asignar su ruta a
`TRACKING_ENV_FILE`. Variables:

| Variable | Responsabilidad |
| --- | --- |
| `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | Acceso al broker compartido. |
| `TRACKING_POSTGRES_USER`, `TRACKING_POSTGRES_DB` | Usuario y base propios; predeterminados `tracking`. |
| `TRACKING_POSTGRES_PASSWORD` | Clave exclusiva de esa base. |
| `TRACKING_DATABASE_URL` | URL PostgreSQL con los mismos usuario, clave y base; host `postgres-tracking:5432`. |
| `TRACKING_BUILD_CONTEXT` | Ruta opcional al repositorio tracking; por defecto `../../scamradar-tracking`. |
| `RPC_TIMEOUT_MS`, `AMQP_PREFETCH` | Opcionales; predeterminados 5000 ms y 10 mensajes. |

Usar credenciales RabbitMQ alfanuméricas de suficiente longitud para la URL que construye Compose.
Codificar los caracteres especiales de las credenciales PostgreSQL en `TRACKING_DATABASE_URL`;
no imprimir las URL.
Desde esta carpeta:

```bash
docker compose --env-file "$TRACKING_ENV_FILE" -p scamradar-tracking-local \
  -f compose.broker.yaml -f compose.tracking.yaml up --build -d
docker compose --env-file "$TRACKING_ENV_FILE" -p scamradar-tracking-local \
  -f compose.broker.yaml -f compose.tracking.yaml logs --tail=30 tracking
docker compose --env-file "$TRACKING_ENV_FILE" -p scamradar-tracking-local \
  -f compose.broker.yaml -f compose.tracking.yaml down
```

`down` conserva los volúmenes. Añadir `--volumes` borra mensajes y datos de seguimiento;
reservarlo para entornos desechables. Las claves iniciales solo se aplican al crear las bases
de los contenedores; cambiar variables no rota credenciales de un volumen existente.

El BFF no necesita puertos directos de tracking: sus futuras operaciones consumen RabbitMQ.
Esta composición entrega el broker y seguimiento, no el entorno integral del producto.
La comprobación del evento real de reports está documentada en
`scamradar-tracking/test/system/README.md`.
