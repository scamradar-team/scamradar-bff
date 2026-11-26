# Broker inicial compartido

`compose.broker.yaml` declara RabbitMQ 4.1, volumen `rabbitmq-data`, comprobación de salud
y red interna. No publica AMQP ni la consola administrativa en el host.
Requiere `RABBITMQ_USER` y `RABBITMQ_PASSWORD` mediante un archivo privado fuera del repositorio.
Configura su ruta absoluta en `BROKER_ENV_FILE`.

Desde esta carpeta:

```bash
docker compose --env-file "$BROKER_ENV_FILE" -p scamradar-broker \
  -f compose.broker.yaml up -d --wait
docker compose --env-file "$BROKER_ENV_FILE" -p scamradar-broker \
  -f compose.broker.yaml down
```

`down` conserva el volumen. Eliminarlo con `--volumes` destruye los mensajes almacenados.
Las credenciales iniciales se aplican cuando RabbitMQ crea su base; cambiar las variables
no modifica las credenciales de un volumen existente.

Otros servicios pueden utilizar `rabbitmq:5672` al componerse en la misma red.
Tracking declara exchanges, colas y bindings a partir de sus contratos versionados;
este archivo proporciona el broker y no implementa lógica de seguimiento.

Para incluir el servicio de seguimiento y su base persistente, consulta
[tracking-local.md](tracking-local.md).

Para verificar el contrato con mensajes reales en una red desechable, sigue
`scamradar-tracking/test/docker.md`, usando la variante que combina ambos archivos Compose.
La configuración inicial no sustituye los manifiestos de despliegue integral.
