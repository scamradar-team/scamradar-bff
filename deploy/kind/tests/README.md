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
