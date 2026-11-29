# Verificación de PostgreSQL privado

Ejecución local del 29/11/2026 con Docker Linux arm64, kind v0.33.0, Kubernetes y
kubectl v1.37.0. Se creó un clúster dedicado con estado externo, credenciales
aleatorias nuevas y PVC vacíos. La orquestación y los manifiestos modificados se
ejecutaron desde el árbol de trabajo de esta entrega.

## Revisiones de las imágenes

| Servicio | Revisión Git de origen |
| --- | --- |
| Analysis | `bf983b0aefdaa2a29d340c851ebe53245ca293e8` |
| Reports | `439e0fae56eee543028e9f5952016c840095ed1e` |
| Tracking | `0f2226a43c0d4435c13542e6a09bf8ec34b019a2` |
| Investigator | `902feecc50071a485c3376d3aa97b5ee99d910e6` |
| BFF | `066862c9cecf2e77493345cd4c5fd6d2bf82e07d` |

## Resultados

- El arranque desde cero creó tres StatefulSets PostgreSQL, tres PVC y tres
  Services ClusterIP. Los Jobs de migración terminaron antes de las aplicaciones.
- Las conexiones psql se realizaron desde clientes temporales, por DNS y TCP al
  Service propietario, con el usuario/base esperados. Se verificaron las tablas
  propias y la ausencia de tablas de los otros dos servicios.
- Cada base rechazó las dos contraseñas ajenas: seis errores explícitos de
  autenticación comprobados. No se contaron fallos de red como rechazos válidos.
- Cada reinicio cambió el UID del Pod y conservó el UID del PVC. La marca escrita
  antes del reemplazo permaneció después en las tres bases.
- Se reaplicaron los tres Jobs sobre los mismos volúmenes: todos completaron,
  conservando esquemas e historiales. Los clientes y tablas de comprobación se
  retiraron; la consulta posterior encontró únicamente las tablas previstas.
- El smoke de servicios pasó antes y después de los reinicios/reaplicación:
  registro/login, caso/análisis/historial privado, reportes, seguimiento y estado
  de investigación consultados mediante sus conexiones reales. La investigación
  registró el fallo previsto por proveedor sin configurar.
- Pasaron 24 pruebas unitarias de configuración y verificación, sintaxis Bash y
  `git diff --check`. Los módulos y pruebas mantienen como máximo 150 líneas.
- Las credenciales generadas no aparecieron en los archivos versionables de los
  seis repositorios. Permanecieron en el estado externo con permisos restringidos.

| Base | Historial comprobado tras reaplicar | Reemplazo de Pod / conservación de PVC / dato |
| --- | --- | --- |
| Analysis | Alembic head `7d4b2a190e63` | Correctos |
| Reports | 3 migraciones; última `20261126000000_ReportWorkflow` | Correctos |
| Tracking | `20261115000000_init` y `20261126000000_request_fingerprint` | Correctos |

La columna `migrations` del resultado de Analysis representa una fila con la
revisión activa de Alembic; no el número de archivos aplicados en su cadena.
Las migraciones Prisma provienen de la imagen de Tracking y no se modificaron.

## Reproducción

Desde la raíz del BFF, con los requisitos del [perfil kind](../kind/README.md):

```sh
STATE_DIR="$HOME/.local/state/scamradar-postgres-verification"
python3 deploy/kind/manage.py up --state "$STATE_DIR" --cluster scamradar-postgres-verification
bash deploy/postgres/verify-persistence.sh --state "$STATE_DIR"
python3 deploy/kind/manage.py check --state "$STATE_DIR"
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/kind/tests -v
```

Usar un estado/nombre nuevos para probar desde cero; para comprobar reaplicación,
repetir `up` con el mismo estado y después `databases`. El resultado dedicado se
guarda en `database-result.json`, sin claves ni datos de cuentas, con UID de Pods y
PVC, tablas e historial. La guía [PostgreSQL privado](../postgres-private.md)
explica conexiones, efectos de los reinicios y recuperación.

La comprobación cubre persistencia local al reemplazar Pods y autenticación entre
instancias independientes. El bloqueo de tráfico por NetworkPolicy requiere CNI
compatible; no se atribuye ese bloqueo al CNI predeterminado de kind. La
persistencia ante eliminación del clúster/nodo o una restauración desde respaldo
no forman parte de esta comprobación.
