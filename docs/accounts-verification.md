# Verificación real de acceso

El entorno usa BFF, el servidor de cuentas del PR #3 integrado de analysis y
PostgreSQL 16 con migraciones desde cero. No reemplaza al proveedor con un doble.
Todo dato y credencial es temporal; la base usa tmpfs y se pierde al detenerse.
Los servicios comparten una red Docker interna sin puertos publicados. No usar
este archivo como despliegue productivo ni conectar bases existentes.

## Preparación sin modificar analysis

Desde la raíz de scamradar-bff, con Docker y Python 3.12 o superior disponibles:

```bash
python3 - <<'PY'
from pathlib import Path
import io, os, secrets, subprocess, tarfile, tempfile
root = Path(tempfile.mkdtemp(prefix='scamradar-accounts-', dir='/private/tmp'))
source = root / 'analysis'
source.mkdir()
data = subprocess.check_output([
    'git', '-C', '../scamradar-analysis', 'archive',
    '327d29efed4264a1268229b093730c273cca71e1'
])
with tarfile.open(fileobj=io.BytesIO(data)) as archive:
    archive.extractall(source, filter='data')
env = root / 'verification.env'
env.write_text(
    f'ANALYSIS_BUILD_CONTEXT={source}\n'
    f'TEST_DATABASE_PASSWORD={secrets.token_hex(24)}\n'
    f'TEST_INTERNAL_TOKEN={secrets.token_hex(32)}\n'
    f'TEST_JWT_SECRET={secrets.token_hex(32)}\n'
)
os.chmod(env, 0o600)
print(env)
PY
```

El commit debe estar disponible localmente (`git fetch origin` en analysis si
fuera necesario). El comando imprime únicamente la ruta del archivo temporal,
no sus credenciales. La fuente de construcción es una copia del commit, no se
cambia la rama ni se modifica el repositorio de analysis.

## Ejecución y limpieza

Sustituir la ruta siguiente por la obtenida, sin copiar los secretos a comandos:

```bash
docker compose --env-file /ruta/verification.env -p scamradar-accounts-test \
  -f compose.accounts-test.yaml up --build --abort-on-container-exit --exit-code-from checks
docker compose --env-file /ruta/verification.env -p scamradar-accounts-test \
  -f compose.accounts-test.yaml down
```

Después eliminar únicamente el directorio temporal generado, incluida su clave.
El código de salida de checks es el resultado de las pruebas. Los demás servicios
se detienen al finalizar; su terminación durante la limpieza no equivale a un fallo
de las aserciones. La construcción de checks ejecuta primero la validación unitaria.

## Evidencia y límites

El 15 de noviembre de 2026 aprobaron las 130 pruebas del BFF y las 6 de integración
real. Se verificaron registro persistido, login, me, errores públicos, roles,
expiración, aislamiento entre usuarios y rechazo de credencial interna incorrecta.
La revisión de rol administrativo vigente también está cubierta por pruebas del
servidor BFF con gateway controlado; no se habilita creación pública de administradores.

El servicio actual usa gRPC sin TLS; aquí se permite explícitamente solo dentro
de esta red de prueba aislada. La configuración de producción del BFF lo rechaza.
La prueba no implementa ni verifica casos: corresponden a SR-T008.
