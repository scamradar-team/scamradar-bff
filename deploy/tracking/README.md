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
