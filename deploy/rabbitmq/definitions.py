#!/usr/bin/env python3
"""Genera las definiciones de RabbitMQ: un usuario por servicio con permisos mínimos.

El broker las importa al arrancar (load_definitions). El archivo solo contiene hashes
salados (rabbit_password_hashing_sha256), nunca las claves en texto plano.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import secrets

HASHING = "rabbit_password_hashing_sha256"
VHOST = "/"

# (configure, write, read) por usuario de servicio. Ver README.md, sección «Permisos».
SERVICE_PERMISSIONS = {
    "analysis": (r"^scamradar\.events$", r"^scamradar\.events$", r"^$"),
    "reports": (r"^scamradar\.events$", r"^scamradar\.events$", r"^$"),
    "bff": (r"^amq\.gen-.*$", r"^scamradar\.rpc$", r"^amq\.gen-.*$"),
    "tracking": (
        r"^(scamradar\.(events|rpc|dlx)|tracking\..+)$",
        r"^(tracking\..+|amq\.default)$",
        r"^(tracking\..+|scamradar\.(events|rpc|dlx))$",
    ),
}
PASSWORD_VARIABLES = {name: f"{name.upper()}_RABBITMQ_PASSWORD" for name in SERVICE_PERMISSIONS}


def hash_password(password, salt=None):
    """Devuelve el hash en el formato de RabbitMQ: base64(sal de 4 bytes + sha256(sal + clave))."""
    salt = salt if salt is not None else secrets.token_bytes(4)
    digest = hashlib.sha256(salt + password.encode("utf-8")).digest()
    return base64.b64encode(salt + digest).decode("ascii")


def build_definitions(admin_user, admin_password, service_passwords):
    """Construye el documento de definiciones.

    admin_user/admin_password: cuenta de operación y diagnóstico (no la usan los servicios).
    service_passwords: clave de cada usuario de SERVICE_PERMISSIONS; deben ser distintas.
    """
    missing = sorted(set(SERVICE_PERMISSIONS) - set(service_passwords))
    if missing:
        raise ValueError(f"Faltan claves de RabbitMQ para: {', '.join(missing)}")
    passwords = [admin_password, *service_passwords.values()]
    if any(len(value) < 12 for value in passwords) or len(set(passwords)) != len(passwords):
        raise ValueError("Cada clave de RabbitMQ debe ser distinta y tener al menos 12 caracteres.")
    users = [{"name": admin_user, "password_hash": hash_password(admin_password),
              "hashing_algorithm": HASHING, "tags": ["administrator"]}]
    permissions = [{"user": admin_user, "vhost": VHOST, "configure": ".*", "write": ".*", "read": ".*"}]
    for name, (configure, write, read) in SERVICE_PERMISSIONS.items():
        users.append({"name": name, "password_hash": hash_password(service_passwords[name]),
                      "hashing_algorithm": HASHING, "tags": []})
        permissions.append({"user": name, "vhost": VHOST, "configure": configure,
                            "write": write, "read": read})
    return {"users": users, "vhosts": [{"name": VHOST}], "permissions": permissions}


def read_env_file(path):
    values = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.lstrip().startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    return values


def main():
    parser = argparse.ArgumentParser(description="Genera definiciones de RabbitMQ desde el archivo privado")
    parser.add_argument("--env-file", required=True, help="Archivo privado del entorno integral")
    parser.add_argument("--output", required=True, help="Ruta de salida, fuera del repositorio")
    args = parser.parse_args()
    try:
        env = read_env_file(args.env_file)
    except FileNotFoundError:
        raise SystemExit(f"No existe el archivo privado {args.env_file}. Créalo desde integrated.env.example.")
    try:
        passwords = {name: env[variable] for name, variable in PASSWORD_VARIABLES.items()}
        document = build_definitions(env["RABBITMQ_USER"], env["RABBITMQ_PASSWORD"], passwords)
    except KeyError as error:
        raise SystemExit(f"Falta la variable {error.args[0]} en el archivo privado.")
    except ValueError as error:
        raise SystemExit(str(error))
    output = Path(args.output)
    output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    # Lectura para el usuario del contenedor de RabbitMQ; solo contiene hashes salados.
    output.chmod(0o644)
    print(f"Definiciones escritas en {output} ({len(document['users'])} usuarios).")


if __name__ == "__main__":
    main()
