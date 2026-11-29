# Pruebas de la consolidación

`test_configuration.py` usa unittest y directorios temporales, sin clúster ni secretos
reales. Comprueba permisos de archivos, separación de claves, correspondencia de tokens,
preservación de credenciales al reaplicar, propiedad del clúster, compatibilidad kubectl,
rechazo de estados inseguros y resolución
obligatoria de imágenes antes de aplicar manifiestos. No sustituye el smoke real.

Desde la raíz del BFF:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/kind/tests -v
```

La prueba integral se ejecuta con `manage.py up` o `manage.py check`; las operaciones
y sus efectos temporales están documentados en el README de kind.

`test_rabbitmq_definitions.py` comprueba los usuarios de RabbitMQ por servicio: hash con el
formato `rabbit_password_hashing_sha256`, ausencia de claves en texto plano, permisos mínimos
(solo analysis y reports escriben en `scamradar.events`, solo el BFF en `scamradar.rpc`, solo
tracking lee sus colas), rechazo de claves repetidas o cortas y que kind entregue a cada servicio
su propio usuario.
