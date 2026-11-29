"""Recolecta únicamente evidencia saneada; excluye trazas, HAR, vídeo y snapshots DOM."""
import io
import json
import re
import tarfile

from credentials import read_environment
from resources import apply_object
from settings import NAMESPACE, kubectl


def sanitize(text, values):
    for key in ("E2E_ADMIN_PASSWORD", "TEST_ADMIN_PASSWORD", "E2E_PROVIDER_CONTROL_TOKEN"):
        if values.get(key):
            text = text.replace(values[key], "[CREDENCIAL_OCULTA]")
    text = re.sub(r"E2e![0-9a-fA-F-]{36}", "[CONTRASEÑA_TEMPORAL]", text)
    return re.sub(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", "[JWT_OCULTO]", text)


def collect(state, successful):
    result = kubectl(state, "-n", NAMESPACE, "logs", "job/playwright-e2e", "-c", "browser",
                     capture_output=True, text=True)
    log = sanitize(result.stdout, read_environment(state / "e2e.env"))
    (state / "playwright.log").write_text(log)
    print(log.strip())
    summary = {"status": "passed" if successful else "failed", "browser": "Chromium",
               "services": "real", "provider": "simulated", "environment": "kind",
               "trace": False, "video": False}
    (state / "e2e-result.json").write_text(json.dumps(summary, indent=2))
    if not successful:
        collect_screenshots(state)


def collect_screenshots(state):
    lock = json.loads((state / "images.lock.json").read_text())
    pod = {"apiVersion": "v1", "kind": "Pod", "metadata": {"name": "e2e-artifacts", "namespace": NAMESPACE},
           "spec": {"restartPolicy": "Never", "automountServiceAccountToken": False, "terminationGracePeriodSeconds": 1,
                    "securityContext": {"runAsNonRoot": True, "runAsUser": 1001, "runAsGroup": 1001},
                    "containers": [{"name": "reader", "image": lock["mapping"]["python:3.12-slim"],
                        "command": ["python", "-c", "import time;time.sleep(600)"],
                        "resources": {"requests": {"cpu": "10m", "memory": "16Mi"},
                                      "limits": {"cpu": "100m", "memory": "64Mi"}},
                        "volumeMounts": [{"name": "results", "mountPath": "/artifacts", "readOnly": True}]}],
                    "volumes": [{"name": "results", "persistentVolumeClaim": {"claimName": "e2e-results"}}]}}
    kubectl(state, "-n", NAMESPACE, "delete", "pod", "e2e-artifacts", "--ignore-not-found")
    apply_object(state, pod)
    try:
        kubectl(state, "-n", NAMESPACE, "wait", "--for=condition=Ready", "--timeout=90s", "pod/e2e-artifacts")
        result = kubectl(state, "-n", NAMESPACE, "exec", "e2e-artifacts", "--", "tar", "cf", "-", "-C", "/artifacts", ".",
                         capture_output=True)
        root = state / "artifacts"
        root.mkdir(exist_ok=True, mode=0o700)
        with tarfile.open(fileobj=io.BytesIO(result.stdout)) as archive:
            members = [item for item in archive.getmembers() if item.isfile() and item.name.endswith(".png")]
            archive.extractall(root, members=members, filter="data")
    finally:
        kubectl(state, "-n", NAMESPACE, "delete", "pod", "e2e-artifacts", "--ignore-not-found")
