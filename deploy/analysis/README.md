# Manifiestos de Analysis

- `configmap.example.yaml`: `GRPC_PORT`, `REPORTS_GRPC_TARGET`, `TRACKING_EXCHANGE`,
  `ANALYSIS_COMPLETED_ROUTING_KEY`, `OUTBOX_POLL_INTERVAL_SECONDS` y `OUTBOX_BATCH_SIZE`;
  destinos y parámetros no sensibles del proceso.
- `deployment.yaml`: Deployment de una réplica con recursos limitados. El contenedor oficial
  aplica Alembic antes de iniciar gRPC; `startupProbe` concede hasta cinco minutos para que
  PostgreSQL responda y las migraciones terminen. Readiness y liveness observan el puerto gRPC.
- `service.yaml`: endpoint gRPC ClusterIP `scamradar-analysis:50051`; no expone NodePort ni LB.

El Secret externo `scamradar-analysis-secrets` debe incluir exactamente `DATABASE_URL`,
`INTERNAL_AUTH_TOKEN` y `RABBITMQ_URL`. `DATABASE_URL` apunta al PostgreSQL privado de
Analysis; `INTERNAL_AUTH_TOKEN` autentica clientes gRPC; `RABBITMQ_URL` permite al outbox
publicar `AnalysisCompleted` en el exchange compartido. No se almacenan valores secretos aquí.

Aplicar el ConfigMap de ejemplo solo después de revisar hostname, nombres de Service y topología.
Crear el Secret mediante el gestor del entorno o un archivo temporal protegido fuera del repo.
La guía `deploy/analysis-reports.md` describe el orden completo de recursos y Jobs.
