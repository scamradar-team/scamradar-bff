# Investigator en Kubernetes

- `configmap.example.yaml`: destinos y límites no sensibles. `MCP_SERVER_URL` apunta al propio
  Service (`scamradar-investigator:8000/mcp/`) y `MCP_ALLOWED_HOSTS` lo admite (protección contra
  DNS rebinding). Destinos gRPC: `scamradar-analysis:50051` y `scamradar-reports:8080`.
- `secrets.example.yaml`: plantilla de `scamradar-investigator-secrets`: `MCP_INTERNAL_TOKEN`,
  `BFF_INTERNAL_TOKEN` (igual a `INVESTIGATOR_INTERNAL_TOKEN` del BFF), `ANALYSIS_INTERNAL_TOKEN`
  (igual a `INTERNAL_AUTH_TOKEN` de analysis) y `ANTHROPIC_API_KEY` opcional.
- `deployment.yaml`: una réplica, puerto 8000, readiness y liveness en `GET /health`, usuario no
  root y sin escalamiento de privilegios.
- `service.yaml`: Service ClusterIP `scamradar-investigator:8000` y NetworkPolicy que solo admite
  al BFF (REST) y al propio investigador (sesión MCP del agente).

Sin base de datos propia: persiste trabajos e informes en analysis. La salida hacia el proveedor del
modelo no se restringe aquí. Verificación: `kubectl exec deploy/scamradar-investigator -n scamradar --
python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health/dependencies').read().decode())"`.

```sh
kubectl apply -f deploy/investigator/configmap.example.yaml   # revisar antes
kubectl create secret generic scamradar-investigator-secrets -n scamradar --from-env-file=/ruta/privada/investigator.env
kubectl apply -f deploy/investigator/service.yaml
kubectl apply -f deploy/investigator/deployment.yaml
```

Imagen: `docker build -t scamradar-investigator:latest ../scamradar-investigator` y `kind load docker-image`.
