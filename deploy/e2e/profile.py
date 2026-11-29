"""Identidad y claves de un perfil de pruebas dedicado; no adopta estados de uso normal."""
import json
from pathlib import Path
import secrets

from settings import write_private, prepare_state, verify_owner
from credentials import read_environment


def prepare_profile(path, cluster=None, port=None):
    root = Path(path).expanduser().resolve()
    marker = root / "e2e-profile.json"
    if (root / "settings.json").exists() and not marker.exists():
        raise ValueError("Usa un estado nuevo: no se inyectarán fixtures en un entorno normal.")
    if not (root / "settings.json").exists() and cluster is None:
        cluster = "scamradar-e2e"
    state, settings = prepare_state(root, cluster, port, None)
    if not marker.exists():
        write_private(marker, json.dumps({"profile": "playwright-disposable", "base_complete": False}))
    profile = json.loads(marker.read_text())
    if profile.get("profile") != "playwright-disposable":
        raise ValueError("El estado no acredita un perfil de pruebas descartable.")
    return state, settings, profile


def ensure_test_credentials(state):
    path = state / "e2e.env"
    if not path.exists():
        password = secrets.token_hex(24)
        values = {"TEST_ADMIN_PASSWORD": password, "E2E_ADMIN_PASSWORD": password,
                  "E2E_ADMIN_EMAIL": "admin-verification@example.test",
                  "E2E_PROVIDER_CONTROL_TOKEN": secrets.token_hex(32)}
        write_private(path, "".join(f"{key}={value}\n" for key, value in values.items()))
    return read_environment(path)


def require_profile(state, ready=True):
    settings = verify_owner(state)
    profile = json.loads((state / "e2e-profile.json").read_text())
    if profile.get("profile") != "playwright-disposable" or (ready and not profile.get("base_complete")):
        raise ValueError("El perfil E2E todavía no está preparado.")
    return settings
