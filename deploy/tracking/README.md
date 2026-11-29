# Tracking en Kubernetes

- `deployment.yaml`: Deployment `scamradar-tracking` (una réplica, sin puertos). Ejecuta
  `node dist/main.js`; las migraciones las aplica antes el Job `migrations/tracking-migrate.yaml`.
  Recibe `DATABASE_URL` de `scamradar-tracking-secrets` y `RABBITMQ_URL` de
  `scamradar-tracking-broker`. Usuario no root, sin escalamiento de privilegios.
- `secrets.example.yaml`: plantilla de `scamradar-tracking-broker` (`RABBITMQ_URL`).

Sin puerto HTTP no hay probes de red. Si el broker se reinicia, tracking reconecta solo
(`ConnectionSupervisor`, espera creciente hasta 30 s) y reactiva sus consumidores; Kubernetes
reinicia el contenedor si el proceso termina.

```sh
kubectl create secret generic scamradar-tracking-broker -n scamradar --from-env-file=/ruta/privada/tracking-broker.env
kubectl apply -f deploy/migrations/tracking-migrate.yaml
kubectl wait --for=condition=complete --timeout=5m -n scamradar job/tracking-migrate
kubectl apply -f deploy/tracking/deployment.yaml
```

Requiere `postgres/postgres-tracking.yaml` y `rabbitmq/` aplicados. Construir y cargar la imagen:
`docker build -t scamradar-tracking:latest ../scamradar-tracking` y
`kind load docker-image scamradar-tracking:latest`.

## Identidad del proceso y comprobación

El Deployment fija `runAsUser: 1000` y `runAsGroup: 1000`, correspondientes al
usuario de la imagen, y conserva `runAsNonRoot: true`. El UID numérico permite al
kubelet verificar la política incluso cuando Dockerfile declara un nombre de usuario.
No retirar la política para solucionar un error de arranque.

Con Secrets externos, imagen cargada y dependencias preparadas según esta guía:

```sh
kubectl rollout status deployment/scamradar-tracking -n scamradar --timeout=180s
kubectl exec deployment/scamradar-tracking -n scamradar -- id
```

El proceso debe mostrar UID/GID 1000. Comprobar también los logs del servicio;
un Pod Running por sí solo no demuestra conexión con sus dependencias.

### Resultado — 29/11/2026

Verificación con la imagen construida desde main en un clúster kind v0.33.0 aislado,
con Secrets temporales y las dependencias PostgreSQL/RabbitMQ de los manifiestos.
El Job Prisma terminó correctamente. El Pod corregido arrancó con UID/GID
1000, conectó con RabbitMQ y respondió ListFollowedDomains por AMQP usando
PostgreSQL real.

Como control negativo, una copia temporal del manifiesto anterior quedó en
CreateContainerConfigError por usuario no numérico con runAsNonRoot. La versión
corregida superó ese bloqueo conservando la política de seguridad. Se retiraron
el clúster descartable, sus volúmenes y las credenciales al terminar.
