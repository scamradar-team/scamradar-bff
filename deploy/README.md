# Comprobación mínima de backend

Para PostgreSQL privado, migraciones y verificación de persistencia, consulta
[postgres-private.md](postgres-private.md).

`smoke/` contiene únicamente manifiestos temporales para el primer smoke test de
SR-T014 en kind: BFF, analysis, PostgreSQL efímero y Job de comprobación. Cada archivo
se documenta en smoke/README.md. No es la configuración de despliegue integral:
no configura frontend, seguimiento, exposición pública ni bases persistentes.
