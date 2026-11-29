# Pruebas del perfil E2E

test_profile.py usa unittest y directorios temporales para rechazar estados normales,
conservar claves con permisos 0600 y permitir retirada parcial sin permitir ejecutar
el navegador antes de preparar el entorno. Comprueba saneamiento de administrador,
control, contraseña sintética y JWT, y origen loopback con sidecar sin excepciones
de seguridad del navegador.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/e2e/tests -v
```

No requiere servicios ni claves reales. La prueba del producto se ejecuta con
run.py run y Playwright en el repositorio web.
