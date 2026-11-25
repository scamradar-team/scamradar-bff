# Smoke test mínimo en kind

- `bff.yaml`: namespace scamradar-smoke, Deployment del BFF y Service ClusterIP;
  obtiene JWT/token de Secret, sin valores versionados ni puertos públicos.
- `analysis.yaml`: Deployment de analysis y PostgreSQL temporal junto con Service
  gRPC interno. Aplica migraciones y usa emptyDir exclusivamente para la prueba.
- `reports.yaml`: reportes reales y otro PostgreSQL temporal. La imagen de verificación
  aplica --migrate-only antes de servir gRPC; análisis consulta reports:8080 al recibir un dominio.
- `checks.yaml`: Job sin reintentos que ejecuta las 6 pruebas existentes de casos
  reales, con presupuesto de 120 s. Comprueba cuentas, casos, resultados y propiedad.

Requisitos: Docker, kubectl y kind. Se utilizó kind v0.33.0, siguiendo la
[instalación oficial](https://kind.sigs.k8s.io/docs/user/quick-start/), con checksum
SHA-256 del binario oficial. Usar kubeconfig temporal para no cambiar contextos
personales. La reproducción de las imágenes está en docs/service-verification.md.

```bash
kind create cluster --name scamradar-sr014 --kubeconfig /tmp/scamradar-check/kubeconfig --wait 120s
docker save --platform=linux/arm64 -o /tmp/scamradar-check/smoke-images.tar scamradar-bff:sr-t014-smoke scamradar-analysis:sr-t014-smoke scamradar-bff-checks:sr-t014-smoke scamradar-reports:sr-t014-smoke postgres:16-alpine
kind load image-archive --name scamradar-sr014 /tmp/scamradar-check/smoke-images.tar
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig apply -f deploy/smoke/bff.yaml
```

El comando docker save fija linux/arm64 para este equipo; usar linux/amd64 en
un host de esa arquitectura. Así no se importan referencias de plataformas
que Docker no descargó.

Crear smoke-secrets en ese namespace mediante --from-file, sin pasar claves
literales en comandos ni guardar Secret YAML en el repositorio. Claves requeridas:
jwt-secret, internal-token y database-password (valores aleatorios temporales).

```bash
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke create secret generic smoke-secrets --from-file=jwt-secret=/tmp/scamradar-check/jwt-secret --from-file=internal-token=/tmp/scamradar-check/internal-token --from-file=database-password=/tmp/scamradar-check/database-password
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig apply -f deploy/smoke/reports.yaml
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke rollout status deployment/reports --timeout=120s
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig apply -f deploy/smoke/analysis.yaml
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke rollout status deployment/analysis --timeout=120s
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke rollout status deployment/bff --timeout=120s
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig apply -f deploy/smoke/checks.yaml
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke wait --for=condition=complete job/cases-check --timeout=120s
kubectl --kubeconfig /tmp/scamradar-check/kubeconfig -n scamradar-smoke logs job/cases-check
kind delete cluster --name scamradar-sr014 --kubeconfig /tmp/scamradar-check/kubeconfig
```

Eliminar después la carpeta temporal de credenciales. La comprobación inicial del 19 de noviembre de 2026 aprobó 6/6 pruebas. Al repetir
con el proveedor actualizado, la creación con dominio exigió incluir reports real;
el primer intento detectó esa dependencia. Se conserva la prueba completa del enlace
y se añade el Deployment correspondiente, sin reemplazarlo por un doble.

El entorno es descartable;
no reutilizarlo para datos reales. Este smoke no verifica persistencia ante pérdida
del Pod ni sustituye la prueba completa de investigación con Docker Compose.

Resultado del 25/11/2026: las seis pruebas pasaron en Kubernetes v1.37.0, con BFF,
análisis y reportes Ready. El Job terminó en 3,81 s. Se retiró el clúster temporal.
