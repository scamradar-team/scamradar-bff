# Despliegue integral local con kind

Este perfil consolida BFF, analysis, reports, tracking e investigator, las tres bases
PostgreSQL y RabbitMQ persistentes. Reutiliza los manifiestos de cada componente;
`resources.json` fija qué archivos participan y el orden de aplicación. La web se
ejecuta aparte en Docker y solo consume GraphQL.

## Requisitos y versiones

- Docker con Linux containers y `docker image save --platform` disponible.
- Python 3.12 o posterior para orquestación con biblioteca estándar; no instala los
  servicios ni sus dependencias en el host.
- kind v0.33.0 y kubectl 1.36–1.38, compatibles con Kubernetes 1.37. Imagen del nodo fijada por
  digest en `settings.py`; puede indicar la ruta de kind mediante `KIND_BIN`.
- Los seis repositorios como carpetas hermanas, con `origin/main` actualizado. La
  construcción de los cinco servicios utiliza `git archive` de esa referencia y no
  incorpora archivos locales sin commit. La web separada usa su checkout actual. `--source-ref` permite elegir explícitamente otra referencia presente
  en todos los repositorios de backend.
- Puertos locales libres: GraphQL 3000 y web 5173 por defecto. Se pueden elegir otros
  al crear el estado con `--port` y `--web-port`; después permanecen asociados a él.

Las imágenes propias reciben etiquetas `kind-<revisión Git>`. `images.lock.json`,
fuera del repositorio, registra revisión, plataforma, etiqueta e identificador de imagen.
PostgreSQL 16/17, RabbitMQ 4.1 y Python del smoke se fijan por digest en `images.py`.
Las imágenes de los cinco servicios se construyen localmente y se cargan en kind;
no se publican en un registro. La exportación por plataforma evita referencias a
arquitecturas que no están descargadas en Docker.

## Arranque desde cero

Desde la raíz de scamradar-bff:

```sh
STATE_DIR="$HOME/.local/state/scamradar-kind"
python3 deploy/kind/manage.py up --state "$STATE_DIR"
python3 deploy/kind/manage.py web --state "$STATE_DIR"
```

Abrir http://127.0.0.1:5173. La web recibe
`VITE_GRAPHQL_URL=http://127.0.0.1:3000/graphql`. No se requiere modificar el frontend.
Con puertos alternativos, usar los valores indicados por `manage.py`. Vite escucha
dentro de su contenedor y Docker publica exclusivamente el loopback del host.

`up` crea un clúster dedicado, genera credenciales temporales independientes para cada
base y los tokens internos, construye versiones y aplica cuatro fases:

1. Namespace, Secrets externos y ConfigMaps; nunca aplica las plantillas de Secrets.
2. Tres PostgreSQL con PVC y RabbitMQ con PVC; espera su disponibilidad.
3. Jobs Alembic, EF Core y Prisma; espera `Complete` antes de iniciar aplicaciones.
4. Cinco Deployments y Services; espera disponibilidad y ejecuta el smoke real.

El Job común de reportes usa `--migrate-only` de la imagen publicada por el
servicio. No construye el bundle EF independiente ni modifica migraciones. Analysis
reaplica Alembic al iniciar, de manera idempotente. Tracking arranca después de Prisma.
Repetir `up` conserva contraseñas y PVC, vuelve a comprobar migraciones y ejecuta el smoke;
no equivale a una rotación de secretos. No ejecutar despliegues simultáneos sobre el mismo estado.

## Estado, configuración y límites de exposición

El directorio de estado debe quedar fuera de cualquier repositorio Git; usa permisos
0700 y sus archivos sensibles 0600. Contiene settings, kubeconfig, identidad del nodo,
claves y lock de imágenes. No versionarlo ni compartirlo. Conservarlo mientras existan
los PVC: generar otras claves no cambia las contraseñas de bases ya inicializadas.
Un conjunto parcial de credenciales detiene el proceso sin reemplazar las existentes.

El kubeconfig y el identificador del contenedor kind se verifican antes de operar;
un clúster recreado con el mismo nombre o un kubeconfig modificado se rechazan. Todas
las llamadas kubectl fijan el contexto del estado y no cambian el contexto del usuario.

Solo BFF tiene NodePort (30080), enlazado a 127.0.0.1 del host por kind. Los servicios
internos conservan ClusterIP; tracking no abre puertos. La API administrativa de kind
también queda en loopback. Las NetworkPolicies aportadas se conservan; su aplicación
efectiva depende de que el CNI elegido las soporte. El smoke comprueba DNS y tráfico
de aplicación, no certifica aislamiento entre Pods de un CNI sin ese soporte.

El perfil es de desarrollo: BFF declara NODE_ENV=development y permite explícitamente
HTTP/gRPC internos sin TLS. CORS solo permite la web en localhost/127.0.0.1 y el puerto
configurado. No es una configuración de producción ni se desactiva la autenticación.

El proveedor externo queda sin configurar. El servidor MCP real y sus clientes gRPC
siguen activos; investigar persiste FAILED/PROVIDER_UNAVAILABLE y mantiene el análisis.
No se sustituye el modelo por un doble ni se afirma un informe completado. No ejecutar
el smoke con una clave real: el comando lo rechaza antes de iniciar una investigación.

## Operación y diagnóstico

```sh
python3 deploy/kind/manage.py status --state "$STATE_DIR"
python3 deploy/kind/manage.py check --state "$STATE_DIR"
kubectl --kubeconfig "$STATE_DIR/kubeconfig" -n scamradar get events --sort-by=.lastTimestamp
kubectl --kubeconfig "$STATE_DIR/kubeconfig" -n scamradar logs deployment/scamradar-bff --tail=50
```

- `ImagePullBackOff`: comprobar build, `images.lock.json` y carga de imágenes en el nodo.
- Un Job no completa: consultar sus logs y la configuración de su base; las aplicaciones
  todavía no se aplican. Corregir la causa y repetir `up` sin borrar PVC.
- `UNAUTHENTICATED`: revisar correspondencia de tokens de BFF/analysis/reports/investigator;
  no regenerar parcialmente archivos para solucionarlo.
- `SERVICE_UNAVAILABLE`: comprobar endpoints, migraciones y consumidores RabbitMQ.
- Error de CORS: abrir la web en el origen/puerto configurado; `localhost` y `127.0.0.1`
  están contemplados, otros orígenes requieren revisar configuración explícitamente.
- Error de propiedad del clúster: detenerse y revisar el estado; no copiar kubeconfigs
  ajenos ni borrar otro clúster con el mismo nombre.

Después de un reemplazo planificado de Pods persistentes, esperar cada rollout y
volver a consultar un caso/reporte existente antes de ejecutar `check`. El smoke
puede fallar correctamente si se lanza durante la indisponibilidad de una base;
no ejecutar ambas comprobaciones simultáneamente.

Los comandos no imprimen claves ni tokens. Los logs del Job de smoke se guardan en
`smoke-result.json` sin credenciales. `check` crea datos sintéticos, por lo que debe
ejecutarse únicamente en este entorno de desarrollo.

La comprobación dedicada de bases, con reinicios y evidencia de PVC, se ejecuta con
`manage.py databases --state "$STATE_DIR"`. Procedimiento y tablas:
[PostgreSQL privado](../postgres-private.md).

## Pruebas y retirada

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/kind/tests -v
python3 deploy/kind/manage.py down --state "$STATE_DIR" --delete-data
```

`down --delete-data` detiene la web y elimina exclusivamente el clúster acreditado por
ese estado: destruye sus PVC y datos locales. Sin el argumento explícito se rechaza.
No borra imágenes Docker ni otros clústeres. Después puede retirar manualmente los
archivos privados de estado. Para una prueba desde cero, usar un estado y nombre de
clúster nuevos. Los resultados comprobados se registran en [verification.md](verification.md).

## Inventario de la orquestación

| Archivo | Responsabilidad, entradas y resultado |
| --- | --- |
| `manage.py` | `main()` recibe operación (incluida `databases`)/estado/puertos/referencia; coordina los módulos y devuelve 0/1. `web()` inicia o retira el Compose externo con la URL del clúster. |
| `settings.py` | `prepare_state()` valida y conserva configuración; `write_private()` escribe con permisos; `run()` acota procesos; `kubectl()` fija contexto; `owner_identity()`/`verify_owner()` acreditan nodo y kubeconfig; `require_tools()` comprueba CLI. |
| `credentials.py` | `ensure_credentials(state)` crea o conserva siete archivos privados; `read_environment(path)` carga claves sin registrarlas. Enlaza únicamente tokens internos que deben coincidir. |
| `images.py` | `build_images(state, source_ref)` construye snapshots y devuelve/escribe el lock; `load_images()` exporta la plataforma local y carga el archivo en kind. `output()` obtiene metadatos no sensibles de CLI. |
| `cluster.py` | `ensure_cluster()` crea/reutiliza el clúster acreditado; `remove_cluster()` elimina solo ese clúster; `verify_exposure()` exige una única entrada externa. |
| `resources.json` | Inventario ordenado de manifiestos aportados por fase, sin Secrets de ejemplo. |
| `resources.py` | `render_resources()` resuelve imágenes y rechaza versiones sin mapear; `configure()` aplica claves externas/configuración BFF; `apply_object()`/`apply_phase()` envían recursos; `deploy()` espera infraestructura, Jobs y aplicaciones. |
| `database_client.py` | `resource(state, kind, name)` consulta metadatos; `sql(state, service, statement, password, rejected)` ejecuta SQL por TCP sin registrar claves y distingue rechazo de autenticación; `database_client(state, service)` administra el cliente psql temporal usando la imagen PostgreSQL desplegada. |
| `database_checks.py` | `check_databases(state)` valida contexto, Services, Jobs, claves y persistencia; devuelve/escribe evidencia sin secretos. `inspect_schema(state, service, password)` devuelve tablas e historial; `restart_database(state, service)` exige otro Pod con el mismo PVC. |
| `checks_runner.py` | `check_cluster()` crea ConfigMap/Job de smoke, recoge su resultado y descubre herramientas MCP desde el Pod investigador. `wait_checks()` distingue éxito, fallo y plazo agotado; requiere proveedor sin clave. |
| `web.compose.yaml` | Contenedor de desarrollo de la web, URL GraphQL configurable y un puerto loopback. |
| `checks/` y `tests/` | Smoke real y pruebas de configuración; sus README describen parámetros, retornos y dependencias. |
