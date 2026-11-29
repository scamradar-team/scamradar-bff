"""Configuración privada y ejecución acotada de las herramientas de despliegue."""
import json
import hashlib
import os
from pathlib import Path
import shutil
import subprocess

DEPLOY = Path(__file__).resolve().parents[1]
REPOSITORY = DEPLOY.parent
NAMESPACE = "scamradar"
NODE_IMAGE = "kindest/node@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5"


def run(command, **kwargs):
    return subprocess.run(command, check=kwargs.pop("check", True), timeout=kwargs.pop("timeout", 600), **kwargs)


def kubectl(state, *arguments, **kwargs):
    settings = verify_owner(state)
    return run(["kubectl", "--kubeconfig", str(state / "kubeconfig"),
                "--context", "kind-" + settings["cluster"], *arguments], **kwargs)


def owner_identity(state, settings):
    identifier = run(["docker", "inspect", settings["cluster"] + "-control-plane", "--format", "{{.Id}}"],
                     capture_output=True, text=True).stdout.strip()
    return {"container": identifier,
            "kubeconfig": hashlib.sha256((state / "kubeconfig").read_bytes()).hexdigest()}


def verify_owner(state):
    settings = json.loads((state / "settings.json").read_text())
    recorded = json.loads((state / "owner.json").read_text())
    if owner_identity(state, settings) != recorded:
        raise ValueError("El clúster o su kubeconfig cambiaron; no se modificará un entorno ajeno.")
    return settings


def write_private(path, content):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        stream.write(content)
    path.chmod(0o600)


def prepare_state(path, cluster=None, port=None, web_port=None):
    state = Path(path).expanduser().resolve()
    if any((parent / ".git").exists() for parent in (state, *state.parents)):
        raise ValueError("El estado y las credenciales deben quedar fuera del repositorio.")
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    state.chmod(0o700)
    settings_file = state / "settings.json"
    if settings_file.exists():
        settings = json.loads(settings_file.read_text())
        for key, value in (("cluster", cluster), ("port", port), ("web_port", web_port)):
            if value is not None and settings[key] != value:
                raise ValueError("El estado existente tiene otra configuración; usa otro directorio.")
    else:
        settings = {"cluster": cluster if cluster is not None else "scamradar-local",
                    "port": port if port is not None else 3000,
                    "web_port": web_port if web_port is not None else 5173}
        import re
        if not re.fullmatch(r"[a-z][a-z0-9-]{0,39}", settings["cluster"]):
            raise ValueError("El nombre del clúster no es válido.")
        for key in ("port", "web_port"):
            if not 1024 <= settings[key] <= 65535:
                raise ValueError("Los puertos locales deben estar entre 1024 y 65535.")
        if settings["port"] == settings["web_port"]:
            raise ValueError("La web y GraphQL necesitan puertos distintos.")
        write_private(settings_file, json.dumps(settings, indent=2))
    return state, settings


def require_tools():
    kind = os.environ.get("KIND_BIN", "kind")
    for command in (kind, "docker", "kubectl", "git"):
        if not shutil.which(command):
            raise ValueError(f"No está disponible la herramienta requerida: {command}")
    version = json.loads(run(["kubectl", "version", "--client", "-o", "json"],
                             capture_output=True, text=True).stdout)["clientVersion"]
    if version["major"] != "1" or not 36 <= int(version["minor"].rstrip("+")) <= 38:
        raise ValueError("Este perfil Kubernetes 1.37 requiere kubectl 1.36, 1.37 o 1.38.")
    return kind
