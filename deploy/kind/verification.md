# Verificación del despliegue integrado

Ejecución local del 29/11/2026. Los comandos de reproducción y los límites están en
[README.md](README.md). Se usaron Docker Linux arm64, kind v0.33.0 y Kubernetes
v1.37.0. La ejecución final utilizó kubectl v1.37.0, descargado del distribuidor oficial
y comprobado mediante SHA-256. No se publicaron imágenes ni se usaron claves externas.

## Revisiones verificadas

| Componente | Revisión Git |
| --- | --- |
| BFF | `5760d17c7c13517aee961eebc13bdc3f0d913765` |
| Analysis | `d304edcac183e0ccbe2e711bb42566344f40c544` |
| Reports | `66fc8e389eda1ff10e782e00f10a0ed5de4e6333` |
| Tracking | `691d4903a13fdf969ac2f699e5444091753b4c43` |
| Investigator | `46e4cec37c9581aa8deda432ca8fbfc5df7b268e` |
| Web, checkout separado | `f80917b0e7cee99c42af63524e54997f7c797380` |

Las cinco imágenes del backend se construyeron desde snapshots Git y recibieron
etiquetas con su revisión; el lock privado de cada ejecución conserva sus imageId.
Los cambios de consolidación de esta entrega se ejecutaron desde el árbol de trabajo.

## Despliegue desde cero

Se ejecutó el perfil completo en dos clústeres independientes con estados y PVC nuevos.
La ejecución final creó los siete Secrets externos y todos los ConfigMaps, aplicó
los manifiestos aportados y completó Alembic, EF Core (`--migrate-only`) y Prisma
antes de aplicar las cinco aplicaciones. Los cuatro StatefulSets y los cinco
Deployments quedaron disponibles. No se aplicaron Secrets con marcadores de ejemplo.

El Job de smoke terminó con código 0 y `status=ok`:

- DNS de tres PostgreSQL, RabbitMQ y las cuatro aplicaciones que tienen Service
  (tracking se comunica sin puerto propio): ocho nombres internos resueltos.
- Entrada GraphQL por el Service del BFF.
- Registro, login, identidad propia y rechazo de consultas sin JWT.
- Caso persistido, reglas/evidencias, historial y rechazo de lectura por otra cuenta.
- Reporte PENDING, lectura privada, antecedentes y distinción de estado no verificado.
- Alta, listado y baja de seguimiento por AMQP; avisos vacíos de una cuenta sin actividad.
- Investigación aceptada por REST, persistida y consultada por gRPC, con fallo real
  PROVIDER_UNAVAILABLE por ausencia de clave; informe nulo y análisis conservado.

Desde el Pod investigador se verificó la salud de dependencias: su cliente MCP abrió
sesión contra el Service interno y descubrió las seis herramientas. No se emplearon
dobles de servicios ni un proveedor de modelo simulado.

## Acceso del frontend y exposición

La web corrió en Docker fuera del clúster, publicada únicamente en loopback. Desde
un navegador se completó el registro, se creó una oferta sintética con referencia
example.test y se vio el resultado 40/100, la regla de anticipo y sus evidencias.
El historial recuperó el caso real y la salida de sesión devolvió al acceso.
Esto comprobó el endpoint externo, las preflight/CORS y la integración Apollo/BFF.
El enlace sintético no se abrió ni se visitó.

La inspección de Services encontró un único NodePort: BFF 30080. Docker publicó
GraphQL en 127.0.0.1:18080, web en 127.0.0.1:18081 y la API administrativa de kind en
otro puerto de loopback. No se publicaron puertos de bases, RabbitMQ, gRPC ni REST
del investigador. La guía permite elegir 3000/5173 u otros puertos libres.

## Persistencia y controles de fallo

Después del recorrido se reemplazaron los Pods de los tres PostgreSQL y RabbitMQ.
Los recuentos de datos sintéticos de análisis, reportes y solicitudes persistidas
de tracking fueron idénticos antes y después (2, 1 y 2 respectivamente). Un mensaje
de comprobación persistente, publicado con confirmación en una cola durable temporal,
sobrevivió al reemplazo del Pod RabbitMQ; se consumió y retiró esa cola al verificarlo.
No se modificaron colas de negocio para realizar esta comprobación.

Un smoke iniciado durante la indisponibilidad de las bases falló en lugar de producir
éxito ficticio; el control de Jobs identifica un fallo sin esperar el plazo completo.
La ejecución final, con dependencias disponibles, volvió a aprobar todo el recorrido.

Las 12 pruebas unittest de configuración aprobaron: permisos de archivos, claves
independientes, tokens compatibles, preservación al reaplicar, rechazo de estado parcial,
versiones obligatorias de imágenes, propiedad del clúster/kubeconfig y compatibilidad
del cliente kubectl. También aprobaron sintaxis Python, límite de 150 líneas por archivo
de código y `git diff --check`.

Los clústeres, contenedores de la web y credenciales de comprobación se retiraron al
terminar. Se conservaron únicamente logs sin secretos e imágenes locales de construcción.
