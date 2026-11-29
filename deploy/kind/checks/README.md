# Smoke del despliegue kind

Este directorio verifica SR-T019 con servicios reales y contratos de `contracts/schema`.
No sustituye la regresión SR-T020. Requiere un entorno descartable con proveedor externo
sin configurar. Crea dos cuentas aleatorias, un caso y un reporte; estos datos permanecen
hasta destruir el entorno. No usa administrador, semillas, dobles ni proveedores simulados.
La URL `https://example.test/oferta` se envía como dato y nunca se visita.

## Ejecución

Monte los cuatro archivos Python juntos mediante ConfigMap en una imagen
`python:3.12-slim` y ejecute `python /checks/smoke.py --connectivity`.
El Job debe poder consultar el BFF por HTTP. Se resuelven ocho servicios por
DNS; las conexiones TCP predeterminadas se limitan al BFF. Para probar
además los tres PostgreSQL, RabbitMQ, analysis y reports use `--connectivity-all` únicamente
desde un contexto autorizado por las políticas de red. Resolver DNS no demuestra TCP.

Use `--mcp` para comprobar salud MCP únicamente desde una red autorizada para acceder
al investigator; el Job normal no necesita ese acceso. La salud también puede comprobarse
desde el propio pod investigator con `check_mcp` y su endpoint de loopback.

Desde el host, omita las opciones de conectividad y configure solo la entrada GraphQL:

```sh
GRAPHQL_URL=http://127.0.0.1:3000/graphql \
python3 smoke.py
```

La salida estándar contiene un único JSON sin tokens, contraseñas, correos ni cuerpos
de respuestas. `status=ok` devuelve código 0; cualquier fallo devuelve código 1, etapa y
comprobaciones ya completadas. Los fallos no imprimen excepciones del transporte.
Las operaciones HTTP tienen timeout de 20 segundos; los estados asíncronos esperan hasta
60 segundos entre consultas de un segundo. El endpoint de salud descubre seis herramientas
MCP con su cliente real; no ejecuta herramientas ni llama al modelo.

## Inventario y conexiones

- `smoke.py`: `main()` procesa opciones, variables y etapas; devuelve 0/1 y emite JSON.
  Conecta `GraphQL`, `run_graphql`, `check_connectivity` y `check_mcp`.
- `client.py`: `require(condition, message)` valida invariantes; `read_json(url, payload,
  token)` retorna JSON HTTP sin registrar secretos. `GraphQL.execute(query, variables,
  token, denied)` devuelve datos o verifica códigos de denegación; `wait_for(query,
  variables, token, field, predicate)` consulta hasta cumplir la condición o agotar plazo.
- `graphql_flow.py`: `account(api)` registra, autentica y verifica identidad USER,
  retornando el token solo en memoria. `run_graphql(api, checks)` verifica casos,
  evidencia, historial, aislamiento y fallo controlado de investigación sin alterar análisis.
  `report_and_tracking(api, owner, other, checks)` verifica lectura PENDING, privacidad,
  antecedentes del dominio, alta/listado/baja de seguimiento y notificaciones vacías de la
  cuenta sin actividad. Agrega etiquetas públicas a `checks`; usa los contratos del BFF.
- `connectivity.py`: `check_connectivity(checks, all_ports)` resuelve los ocho servicios y
  conecta TCP según el alcance seleccionado; `check_mcp(url, checks)` verifica las seis
  herramientas exactas, ausencia de error MCP y estado degradado por proveedor sin configurar.
  Ambas funciones agregan etiquetas públicas y no retornan credenciales ni respuestas.

Todos los módulos dependen exclusivamente de la biblioteca estándar de Python 3.12.
