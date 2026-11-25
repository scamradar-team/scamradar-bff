# Despliegue de analysis y reports

Estos manifiestos describen los Deployments y Services internos de
`scamradar-analysis` y `scamradar-reports` en el namespace `scamradar`. Las imágenes
`scamradar-analysis:latest` y `scamradar-reports:latest` son referencias
configurables: cámbialas por las referencias publicadas en el entorno destino.
No se incluye un manifiesto para crear el namespace ni recursos globales del clúster.

## Recursos y puertos

| Componente | Manifiestos | Puerto interno | Service |
| --- | --- | --- | --- |
| analysis | `analysis/deployment.yaml`, `analysis/service.yaml` | gRPC/TCP 50051 | ClusterIP `scamradar-analysis:50051` |
| reports | `reports/deployment.yaml`, `reports/service.yaml` | gRPC/TCP 8080 | ClusterIP `scamradar-reports:8080` |

Las probes de ambos Deployments usan `tcpSocket`: liveness detecta que el puerto
del proceso dejó de aceptar conexiones y reinicia el contenedor tras tres fallos;
readiness retira temporalmente el Pod del Service mientras el puerto no acepte
conexiones. No realizan una llamada RPC de salud.

## Configuración externa obligatoria

Antes de crear los Deployments, el namespace `scamradar` debe existir y deben
crearse los ConfigMaps y Secrets nombrados en `envFrom`. Los archivos
`configmap.example.yaml` solo contienen valores no sensibles y pueden servir de
plantilla; revisar sus destinos y parámetros para el entorno.

| Componente | ConfigMap: claves exactas | Secret: claves exactas |
| --- | --- | --- |
| analysis | `GRPC_PORT`, `REPORTS_GRPC_TARGET`, `TRACKING_EXCHANGE`, `OUTBOX_POLL_INTERVAL_SECONDS`, `OUTBOX_BATCH_SIZE` | `DATABASE_URL`, `INTERNAL_AUTH_TOKEN` |
| reports | `ASPNETCORE_URLS`, `POSTGRES_HOST`, `POSTGRES_PORT` | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` |

`DATABASE_URL` debe contener la cadena de conexión completa, incluidas las
credenciales, por lo que pertenece al Secret y no al ConfigMap. Configurar allí
`INTERNAL_AUTH_TOKEN` con el token interno que valida el servicio analysis.
El Secret de reports proporciona usuario, base y contraseña; el ConfigMap define
el host `postgres-reports` y el puerto `5432`. No guardar valores reales de Secrets
en el repositorio. La guía de [PostgreSQL privado](postgres-private.md) documenta
PVC, políticas de red, migraciones y persistencia.

## Aplicación

Tras crear los recursos externos con los valores del entorno y confirmar las
imágenes, aplicar en este orden:

```bash
kubectl apply -f deploy/analysis/configmap.example.yaml
kubectl apply -f deploy/reports/configmap.example.yaml
kubectl apply -f deploy/analysis/service.yaml
kubectl apply -f deploy/reports/service.yaml
kubectl apply -f deploy/analysis/deployment.yaml
kubectl apply -f deploy/reports/deployment.yaml
```

Los Secrets deben crearse por el mecanismo de gestión de secretos del entorno
antes de aplicar los Deployments. `postgres/secrets.example.yaml` contiene solo
marcadores `CHANGE_ME_*`; no lo apliques directamente.
