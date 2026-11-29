# PostgreSQL privado, migraciones y persistencia

Cada servicio conserva su PostgreSQL, usuario, contraseña, Service `ClusterIP` y PVC
independientes de 1 GiB. Ninguna base publica puertos del host. Los StatefulSets
montan `/var/lib/postgresql/data` con `subPath: pgdata`; un reemplazo de Pod conserva
el PVC. Eliminar el clúster kind destruye sus volúmenes locales.

## Conexiones y tablas

| Servicio | Destino interno / Secret | Usuario / base | Tablas de aplicación |
| --- | --- | --- | --- |
| Analysis | `postgres-analysis:5432` / `scamradar-analysis-secrets` | `analysis_user` / `scamradar_analysis` | `accounts`, `cases`, `case_analyses`, `analysis_jobs`, `analysis_reports`, `outbox_events`, `investigation_retries` |
| Reports | `postgres-reports:5432` / `scamradar-reports-secrets` | `reports_user` / `scamradar_reports` | `reports`, `report_reviews`, `report_outbox` |
| Tracking | `postgres-tracking:5432` / `scamradar-tracking-secrets` | `tracking` / `tracking` | `subscriptions`, `notifications`, `processed_events`, `processed_requests` |

Analysis usa `DATABASE_URL` con driver psycopg2; Tracking usa `DATABASE_URL` con
Prisma. Reports obtiene host/puerto del ConfigMap y usuario/contraseña/base del
Secret. Las tres claves PostgreSQL también inicializan sus StatefulSets.
Los tokens internos y las claves RabbitMQ son independientes de las contraseñas
PostgreSQL. Ningún servicio necesita credenciales ni tablas de otra base.

Las relaciones permanecen dentro de cada base: cuentas/casos/análisis e
investigaciones en Analysis, reportes/revisiones/outbox en Reports y
suscripciones/notificaciones en Tracking. Los identificadores externos se
intercambian mediante contratos de servicio, sin relaciones entre bases.

Los historiales son `alembic_version`, `__EFMigrationsHistory` y
`_prisma_migrations`. Las migraciones originales se conservan en sus servicios:
Alembic (`alembic/versions`), EF Core (`ScamRadar.Reports.Api/Migrations`) y
Prisma (`prisma/migrations`). Tracking aplica tanto la inicial como la migración
`20261126000000_request_fingerprint`, sin copiar ni reescribir SQL aquí.

## Arranque reproducible

Requisitos y versiones: [perfil kind](kind/README.md). Desde la raíz del BFF:

```sh
STATE_DIR="$HOME/.local/state/scamradar-kind"
python3 deploy/kind/manage.py up --state "$STATE_DIR"
```

Para una comprobación desde cero, usar un directorio externo y un nombre de
clúster nuevos mediante `--state` y `--cluster`; elegir puertos libres si corresponde.
El perfil construye imágenes desde revisiones Git, crea los tres PVC y las bases,
ejecuta los Jobs y espera `Complete` antes de iniciar las aplicaciones:

| Job | Comando de la imagen del servicio |
| --- | --- |
| `analysis-migrate` | `alembic upgrade head` |
| `reports-migrate` | entrada habitual con argumento `--migrate-only` |
| `tracking-migrate` | `npm run migrate:deploy` desde `/app` |

El Job común de Reports utiliza la misma imagen versionada que su Deployment.
No requiere construir un bundle EF separado. Repetir el despliegue conserva claves
y volúmenes y reaplica las migraciones existentes de forma idempotente.

El estado queda fuera de Git con permisos 0700, y credenciales/kubeconfig con 0600.
`credentials.py` genera claves aleatorias distintas en `analysis.env`, `reports.env`
y `tracking.env`, además de los secretos de comunicación del perfil. No aplicar
`postgres/secrets.example.yaml`: solo documenta claves con marcadores de ejemplo.
No regenerar contraseñas sobre PVC inicializados; conservar el estado mientras
existan los volúmenes. La rotación requiere un procedimiento coordinado de la base.

## Comprobación y reinicio

```sh
python3 deploy/kind/manage.py databases --state "$STATE_DIR"
# Entrada equivalente:
bash deploy/postgres/verify-persistence.sh --state "$STATE_DIR"
```

El comando verifica propietario y contexto del clúster antes de operar. Crea un
cliente psql temporal por base, con las etiquetas autorizadas para migración, y usa
DNS/Service y TCP autenticado. Comprueba tablas propias, historial de migraciones,
Jobs completados y ausencia de tablas de otro servicio. Cada base debe rechazar
las dos contraseñas ajenas con un error de autenticación, no con un fallo de red.
Las claves viajan por stdin y no aparecen en argumentos ni resultados.

A continuación escribe una marca aleatoria, ejecuta `rollout restart` de cada
StatefulSet y espera disponibilidad. Exige un UID de Pod diferente, el mismo UID
de PVC y la marca persistida. Retira sus tablas y clientes temporales, y registra
solo metadatos no sensibles en `database-result.json` del estado externo. Este
comando provoca indisponibilidad breve: ejecutarlo en el entorno local dedicado,
sin despliegues ni comprobaciones simultáneas.

Para reiniciar una base manualmente, usar el kubeconfig del estado:

```sh
kubectl --kubeconfig "$STATE_DIR/kubeconfig" -n scamradar rollout restart statefulset/postgres-analysis
kubectl --kubeconfig "$STATE_DIR/kubeconfig" -n scamradar rollout status statefulset/postgres-analysis --timeout=300s
```

Repetir para Reports y Tracking si corresponde. Conservar StatefulSets, PVC y
Secrets. Tras recuperar las bases, `manage.py check --state "$STATE_DIR"` comprueba
la conexión de las aplicaciones con datos sintéticos. No ejecutar el smoke durante
un reinicio. Si falla una migración, consultar los logs del Job, corregir su causa y
repetir `up`; no borrar el volumen para ocultar el fallo.

Las NetworkPolicies admiten únicamente la aplicación propietaria y su migrador.
Su aplicación efectiva necesita un CNI compatible. El kind predeterminado permite
verificar Services privados, autenticación y almacenamiento; no demuestra bloqueo
de tráfico mediante NetworkPolicy. Las imágenes PostgreSQL usan 16 para Analysis y
Reports, y 17 para Tracking, alineadas con los entornos de esos servicios.

Pruebas y resultados: [verificación PostgreSQL](postgres/verification.md).
