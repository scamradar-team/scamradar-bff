# Entrada GraphQL en kind

`deployment.yaml` inicia el BFF con UID/GID 1000, límites de recursos y probes TCP.
Lee `scamradar-bff-config` y `scamradar-bff-secrets`, creados por la consolidación de
`deploy/kind/resources.py` a partir del estado privado externo. Su imagen se resuelve
a una etiqueta con revisión Git antes de aplicar; no se despliega latest.

`service.yaml` es la única entrada NodePort (30080 → 3000). La configuración kind
la enlaza exclusivamente a 127.0.0.1 del host. El puerto exterior es configurable
en el estado local; bases, broker y servicios de negocio conservan ClusterIP.

Esta configuración es para desarrollo local: NODE_ENV=development y transporte
interno sin TLS explícito, compatible con los servicios disponibles. No es una
configuración de producción. CORS permite únicamente los dos orígenes locales
de la web en el puerto elegido. Credenciales y JWT no se guardan en ConfigMaps.

La guía de arranque, diagnóstico y verificación está en [kind](../kind/README.md).
