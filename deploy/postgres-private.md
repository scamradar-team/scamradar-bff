# PostgreSQL privado y migraciones

Cada servicio usa su StatefulSet, PVC de 1 GiB, credenciales y Service `ClusterIP`
independientes. Los pods montan el PVC en `/var/lib/postgresql/data` con `subPath:
pgdata`; no se publica ningún puerto en el host. Las NetworkPolicies permiten
ingreso solo desde el pod de servicio y su Job de migración. El CNI del clúster debe
implementar NetworkPolicy para que esas reglas se apliquen.

## Configuración y esquemas

| Servicio | Service / Secret | Configuración de conexión |
| --- | --- | --- |
| analysis | `postgres-analysis:5432` / `scamradar-analysis-secrets` | `DATABASE_URL` (psycopg2) y `INTERNAL_AUTH_TOKEN`; usuario y DB `analysis_user` / `scamradar_analysis`. |
| reports | `postgres-reports:5432` / `scamradar-reports-secrets` | ConfigMap `scamradar-reports-config`: `POSTGRES_HOST`, `POSTGRES_PORT`, `ASPNETCORE_URLS`; Secret: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`. |
| tracking | `postgres-tracking:5432` / `scamradar-tracking-secrets` | `DATABASE_URL` (Prisma) y `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`; usuario y DB `tracking` / `tracking`. Usa PostgreSQL 17 como el Compose hermano. |

analysis crea `accounts`, `cases`, `case_analyses`, `analysis_jobs`,
`analysis_reports` y `outbox_events` mediante Alembic. reports crea `reports`,
con índice `ix_reports_domain` y columna `evidence_references` (`text[]`).
tracking crea `subscriptions`, `notifications`, `processed_events` y
`processed_requests`, según `../scamradar-tracking/prisma/schema.prisma` y la
migración `20261115000000_init`; no se modifica ninguno de esos archivos.

La imagen tracking trabaja en `/app` e incluye `prisma/schema.prisma`,
`prisma.config.ts` y `prisma/migrations/`. El Job ejecuta el script exacto
`npm run migrate:deploy` de `package.json` desde `/app`; Prisma toma el schema y
la ruta de migraciones de `prisma.config.ts`, y `DATABASE_URL` del Secret.
El proyecto no tiene carpeta `deploy/` ni ConfigMap: no expone puertos y su
comunicación de servicio es por RabbitMQ; `RABBITMQ_URL` es necesaria para el
servicio, pero no para el Job de migración. Compose publica PostgreSQL en
`localhost:5433` solo para desarrollo; dentro del clúster se usa
`postgres-tracking:5432`. El Dockerfile no fija un nombre de imagen; el manifiesto
usa la etiqueta local `scamradar-tracking:latest`.

`secrets.example.yaml` solo contiene marcadores `CHANGE_ME_*`; no lo apliques.
Prepara fuera del repositorio estos archivos con permisos `0600`:
`$HOME/.config/scamradar/{analysis,reports,tracking}.secret.env`. Deben incluir
las claves declaradas en la plantilla (analysis además `DATABASE_URL` e
`INTERNAL_AUTH_TOKEN`; tracking además `DATABASE_URL`). Las contraseñas de las
cadenas URL deben codificarse para URL. El script los carga directamente en
Secrets Kubernetes y no imprime sus valores.

## Construcción y arranque

Necesitas Docker, kubectl con contexto al clúster y las imágenes de analysis,
reports y tracking. Construye tracking desde el Dockerfile hermano y el migrador
reports con las migraciones existentes:

```bash
docker build -t scamradar-tracking:latest ../scamradar-tracking
docker build -f deploy/migrations/reports-migrator.Dockerfile \
  -t scamradar-reports-migrator:latest ../scamradar-reports
```

La imagen resultante ejecuta el bundle EF Core (`dotnet ef migrations bundle`),
construido desde las migraciones existentes de reports. En kind carga esa imagen
y las imágenes de servicio/migración requeridas con `kind load docker-image`.
La imagen tracking conserva `prisma/schema.prisma` y las migraciones originales;
el Job las aplica con `npm run migrate:deploy`.

Desde la raíz del repositorio, ejecuta:

```bash
bash deploy/postgres/verify-persistence.sh
kubectl apply -f deploy/analysis/service.yaml
kubectl apply -f deploy/reports/service.yaml
kubectl apply -f deploy/analysis/deployment.yaml
kubectl apply -f deploy/reports/deployment.yaml
```

El script crea el namespace `scamradar`, actualiza Secrets desde los archivos
locales, aplica ConfigMaps y las tres bases, espera a PostgreSQL, ejecuta los Jobs
de migración y valida que datos de prueba no aparezcan en las otras bases. Luego
reinicia cada StatefulSet y verifica que el registro de prueba siga en su PVC.
No elimina PVCs. Repetirlo vuelve a ejecutar los Jobs; las migraciones son
repetibles.

## Validación sin clúster

Si kind o kubectl no están disponibles, valida sintaxis y estructura YAML con
PyYAML. Para el API server, cuando haya kubectl, usa `kubectl apply
--dry-run=client -f <manifiesto>` (y `--dry-run=server` con un clúster activo).
La prueba real requiere un clúster con StorageClass por defecto y un CNI que aplique
NetworkPolicies; no se ejecuta en este entorno si esas herramientas faltan.
