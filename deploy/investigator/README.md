# Investigator en Kubernetes

- `configmap.example.yaml`: destinos y límites no sensibles. `MCP_SERVER_URL` apunta al propio
  Service (`scamradar-investigator:8000/mcp/`) y `MCP_ALLOWED_HOSTS` lo admite (protección contra
  DNS rebinding). Destinos gRPC: `scamradar-analysis:50051` y `scamradar-reports:8080`.
- `secrets.example.yaml`: plantilla de `scamradar-investigator-secrets`: `MCP_INTERNAL_TOKEN`,
  `BFF_INTERNAL_TOKEN` (igual a `INVESTIGATOR_INTERNAL_TOKEN` del BFF), `ANALYSIS_INTERNAL_TOKEN`
  (igual a `INTERNAL_AUTH_TOKEN` de analysis) y la clave opcional del proveedor del modelo:
  `GEMINI_API_KEY` con `LLM_PROVIDER=gemini` (por defecto) o `ANTHROPIC_API_KEY` con
  `LLM_PROVIDER=anthropic`. El ConfigMap fija `LLM_PROVIDER` y el modelo de cada proveedor.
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

## Identidad del proceso y comprobación

El Deployment fija `runAsUser: 10001` y `runAsGroup: 10001`, correspondientes al
usuario de la imagen, y conserva `runAsNonRoot: true`. El UID numérico permite al
kubelet verificar la política incluso cuando Dockerfile declara un nombre de usuario.
No retirar la política para solucionar un error de arranque.

Con Secrets externos, imagen cargada y dependencias preparadas según esta guía:

```sh
kubectl rollout status deployment/scamradar-investigator -n scamradar --timeout=180s
kubectl exec deployment/scamradar-investigator -n scamradar -- id
```

El proceso debe mostrar UID/GID 10001. Comprobar también los logs del servicio;
un Pod Running por sí solo no demuestra conexión con sus dependencias.

### Resultado — 29/11/2026

Verificación con la imagen construida desde main en un clúster kind v0.33.0 aislado,
con Secrets temporales y las dependencias PostgreSQL/RabbitMQ de los manifiestos.
El Pod corregido quedó Ready con UID/GID 10001. GET /health respondió y el
cliente MCP descubrió las seis herramientas mediante el Service interno.

Como control negativo, una copia temporal del manifiesto anterior quedó en
CreateContainerConfigError por usuario no numérico con runAsNonRoot. La versión
corregida superó ese bloqueo conservando la política de seguridad. Se retiraron
el clúster descartable, sus volúmenes y las credenciales al terminar.
