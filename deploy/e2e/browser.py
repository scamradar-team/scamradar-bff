"""Ejecuta Playwright sin reintentos automáticos contra el entorno preparado."""
import json
import time

from browser_images import build_browser_images
from browser_job import browser_job, nginx_config
from evidence import collect
from resources import apply_object
from settings import NAMESPACE, kubectl, require_tools


def wait_browser(state):
    deadline = time.monotonic() + 660
    while time.monotonic() < deadline:
        result = kubectl(state, "-n", NAMESPACE, "get", "job", "playwright-e2e", "-o", "json",
                         capture_output=True, text=True)
        status = json.loads(result.stdout).get("status", {})
        if status.get("succeeded", 0):
            return True
        if status.get("failed", 0):
            return False
        time.sleep(2)
    return False


def run_browser(state, settings):
    lock = build_browser_images(state, settings, require_tools())
    apply_object(state, nginx_config())
    apply_object(state, {"apiVersion": "v1", "kind": "PersistentVolumeClaim",
                        "metadata": {"name": "e2e-results", "namespace": NAMESPACE},
                        "spec": {"accessModes": ["ReadWriteOnce"], "resources": {"requests": {"storage": "1Gi"}}}})
    kubectl(state, "-n", NAMESPACE, "delete", "job", "playwright-e2e", "--ignore-not-found")
    apply_object(state, browser_job(lock["images"]))
    successful = wait_browser(state)
    collect(state, successful)
    if not successful:
        raise RuntimeError("Playwright detectó un fallo; revisa playwright.log y la evidencia saneada.")
    print("Recorrido aprobado: servicios reales; solo el proveedor del modelo fue simulado.")
