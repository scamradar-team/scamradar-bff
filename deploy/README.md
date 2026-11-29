# Despliegue y comprobaciones

El despliegue integral reproducible en kind está en [kind/README.md](kind/README.md).
Consolida los manifiestos aportados, las migraciones y la entrada GraphQL del BFF;
incluye conexión de la web, smoke real y diagnóstico desde un clúster vacío.

`compose.broker.yaml` define el broker inicial compartido. Consulta [broker.md](broker.md)
para credenciales, uso y verificación con tracking.

`compose.tracking.yaml` aporta el servicio de seguimiento y su PostgreSQL privado con volumen
persistente al broker compartido. Arranque y variables: [tracking-local.md](tracking-local.md).

Para PostgreSQL privado, migraciones y verificación de persistencia, consulta
[postgres-private.md](postgres-private.md).

`smoke/` contiene únicamente manifiestos temporales para el primer smoke test de
SR-T014 en kind: BFF, analysis, PostgreSQL efímero y Job de comprobación. Cada archivo
se documenta en smoke/README.md. No es la configuración de despliegue integral:
no configura frontend, seguimiento, exposición pública ni bases persistentes.

Los Deployments y Services de las aplicaciones Analysis/Reports están documentados en
[analysis-reports.md](analysis-reports.md), con sus variables externas y probes.

El entorno integral local (broker, tracking, analysis, reports, investigator y BFF en una sola
red), sus comprobaciones y los manifiestos de RabbitMQ, tracking e investigator están en
[integrated.md](integrated.md).

La [regresión Playwright](e2e/README.md) usa un clúster dedicado con servicios reales
y solo el proveedor del modelo simulado.
