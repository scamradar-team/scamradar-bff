# Recursos de PostgreSQL

Esta carpeta contiene infraestructura privada; no implementa esquemas de negocio.
La guía [PostgreSQL privado](../postgres-private.md) documenta tablas, conexiones,
arranque, reinicio y migraciones de las imágenes propietarias.

| Archivo | Responsabilidad y conexión |
| --- | --- |
| `postgres-analysis.yaml` | PVC, StatefulSet PostgreSQL 16, Service ClusterIP y NetworkPolicy de Analysis; consume `scamradar-analysis-secrets` y permite su aplicación/migrador. |
| `postgres-reports.yaml` | Los mismos recursos independientes para Reports, PostgreSQL 16 y su Secret propio. |
| `postgres-tracking.yaml` | Los mismos recursos independientes para Tracking, PostgreSQL 17 y su Secret propio. |
| `secrets.example.yaml` | Plantilla de nombres y claves; los marcadores no se aplican ni sustituyen por valores reales en Git. El perfil kind genera los archivos externos. |
| `verify-persistence.sh` | Entrada Bash que reenvía argumentos, incluido `--state`, a `manage.py databases`; devuelve su código de salida. Necesita Python y las CLI del perfil kind. No opera sobre el contexto global de kubectl. |
| `verification.md` | Versiones, procedimiento reproducible y resultados de migración, autenticación y reemplazo de Pods. |

`verify-persistence.sh` requiere un estado ya desplegado mediante `manage.py up`.
No crea nuevas contraseñas ni elimina volúmenes. La verificación tiene efectos
temporales sobre las tres bases y debe ejecutarse sin operaciones concurrentes.
