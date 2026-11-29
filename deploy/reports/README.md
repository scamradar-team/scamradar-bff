# Manifiestos de Reports

- `configmap.example.yaml`: URLs de escucha, host/puerto de PostgreSQL y host/puerto,
  exchange, cola y routing key de RabbitMQ.
- `deployment.yaml`: Deployment de una réplica. Un init container con imagen fijada por digest
  espera hasta 60 intentos (120 segundos) a que PostgreSQL acepte conexiones y falla si agota
  el plazo; después del Job EF Core se inicia gRPC. La startup probe permite hasta 150 segundos
  para abrir el listener; readiness y liveness observan el puerto gRPC.
- `service.yaml`: endpoint gRPC ClusterIP `scamradar-reports:8080`; no publica el proceso.

El Secret externo `scamradar-reports-secrets` incluye exactamente `POSTGRES_DB`,
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `REPORTS_INTERNAL_TOKEN`, `RABBITMQ_USER` y
`RABBITMQ_PASSWORD`. El token valida llamadas internas y las credenciales conectan con el
broker. PostgreSQL se configura mediante `POSTGRES_HOST`/`POSTGRES_PORT` en ConfigMap.

Ejecutar `deploy/migrations/reports-migrate.yaml` y esperar su finalización antes de aplicar
el Deployment. El ejemplo ConfigMap no contiene secretos. La guía
`deploy/analysis-reports.md` explica su creación externa y el orden de aplicación.
