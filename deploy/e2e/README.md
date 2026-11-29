# Recorrido Playwright con servicios reales

Este perfil usa kind, los cinco servicios, tres PostgreSQL, RabbitMQ, REST, gRPC y
MCP reales. El único doble es el proveedor externo del modelo: `PolicyProvider`
del investigador, identificado en los manifiestos y resultados. No usa interceptores
de GraphQL, page.route ni bases en memoria en el recorrido.

## Ejecución

Requiere los seis repositorios como carpetas hermanas y las herramientas del
[perfil kind](../kind/README.md): Docker, Python 3.12+, kind v0.33.0 y kubectl 1.36–1.38.
Actualizar origin/main de los servicios antes de construir. Desde la raíz del BFF:

```sh
STATE_DIR="$HOME/.local/state/scamradar-e2e"
python3 deploy/e2e/run.py prepare --state "$STATE_DIR" --cluster scamradar-e2e
python3 deploy/e2e/run.py run --state "$STATE_DIR"
python3 deploy/e2e/run.py down --state "$STATE_DIR" --delete-data
```

Elegir un estado privado nuevo fuera de Git. `prepare` rechaza estados de uso normal,
crea el entorno y aplica fixtures solo tras completar el smoke inicial de kind.
`--source-ref HEAD` usa las revisiones actuales de los checkouts, como el workflow;
por defecto usa origin/main. La web y sus pruebas se construyen desde el árbol de
trabajo, registrando revisión, huella de archivos y plataforma. No ejecutar dos
recorridos simultáneos sobre el mismo estado.

## Fixtures y seguridad

Una contraseña aleatoria crea una cuenta ADMIN sintética usando el fixture existente
de análisis. El registro público continúa asignando USER. Las claves se guardan fuera
del repositorio con permisos 0600, en un directorio 0700; no se imprimen sus valores.

El investigador conserva su imagen y clientes reales. Un ConfigMap monta la entrada
exclusiva de verificación y el proveedor simulado de su revisión construida. El endpoint
PUT /verification/provider acepta {fail:boolean} y exige un Bearer temporal independiente;
sin clave devuelve HTTP 401. No existe en el Deployment ni la entrada normales. Solo
el Pod E2E recibe permiso adicional de red dentro de este perfil. No se usa API externa.

El Job ejecuta Chromium y una web estática en un sidecar nativo de Kubernetes. Comparten
http://127.0.0.1:8080, contexto local seguro para Web Crypto. Nginx reenvía /graphql al
Service real del BFF y conserva las cabeceras del runtime. No se deshabilita seguridad
del navegador ni se agregan excepciones para orígenes inseguros. Node 24 y la versión
de Playwright coinciden con los requisitos de las pruebas web.

## Resultados y diagnóstico

Las dos pruebas seriales de scamradar-web/tests/e2e comprueban acceso, caso, resultado,
evidencias, reporte PENDING, seguimiento, revisión ADMIN con motivo, aviso marcado como
leído e informe completado. La segunda conserva el análisis ante un fallo del proveedor
y reintenta el mismo trabajo. No hay reintentos automáticos de pruebas.

`playwright.log` está saneado y `e2e-result.json` identifica éxito/fallo y proveedor
simulado. Solo se recuperan capturas PNG de fallo; se excluyen snapshots DOM, HAR,
trazas y video. Los logs ocultan claves de administrador/control, contraseñas sintéticas
y JWT. Las capturas usan datos de prueba y campos de contraseña enmascarados; revisar
antes de compartir. El workflow retiene únicamente esa evidencia durante siete días.

```sh
python3 deploy/e2e/run.py status --state "$STATE_DIR"
kubectl --kubeconfig "$STATE_DIR/kubeconfig" -n scamradar get events --sort-by=.lastTimestamp
```

Un fallo devuelve código no cero. Puede retirarse una preparación parcial si el clúster
ya está acreditado. `down --delete-data` elimina únicamente ese clúster, sus datos y PVC;
no modifica otros entornos. Después pueden borrarse las credenciales del estado. Las
imágenes locales quedan disponibles. Los resultados están en [verification.md](verification.md).

## Inventario de código

| Archivo | Responsabilidad, entradas y resultados |
| --- | --- |
| run.py | main() recibe operación/estado/revisión/puerto, coordina prepare/run/status/down y devuelve 0/1. Reutiliza la orquestación kind. |
| profile.py | prepare_profile() acredita estado dedicado; ensure_test_credentials() crea/conserva claves; require_profile(state, ready) verifica propiedad y preparación, permitiendo retirada parcial explícita. |
| provision.py | provision() monta proveedor, permisos de red y CORS del perfil; seed_administrator() ejecuta el fixture ADMIN; patch() envía cambios al clúster propio. |
| browser_images.py | build_browser_images() calcula huella del árbol web, construye runtime/Chromium, registra revisiones y carga imágenes por plataforma. Devuelve el lock. |
| browser_job.py | browser_job(images) devuelve Job/sidecar sin claves literales; nginx_config() devuelve ConfigMap del proxy local. |
| browser.py | run_browser() crea recursos, espera y recoge resultados; wait_browser() distingue éxito/fallo/plazo de 660 segundos. |
| evidence.py | sanitize(text, values) oculta credenciales; collect() guarda resumen/log; collect_screenshots() extrae solo PNG al directorio privado. |
| fixtures/ | Entrada del investigador y proxy Nginx exclusivos de verificación; interfaces y permisos en su README. |
| tests/ | Unittest del perfil, credenciales, seguridad del navegador y saneamiento de evidencia. |
