"""Job de smoke y comprobación MCP dentro de la red autorizada del investigador."""
import json
import time
from settings import DEPLOY, NAMESPACE, kubectl
from credentials import read_environment
from resources import apply_object


def wait_checks(state):
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        result = kubectl(state, "-n", NAMESPACE, "get", "job", "deployment-check", "-o", "json",
                         capture_output=True, text=True)
        status = json.loads(result.stdout).get("status", {})
        if status.get("succeeded", 0) > 0:
            return
        if status.get("failed", 0) > 0:
            raise RuntimeError("El Job de smoke falló; revisa smoke-result.json y los logs del clúster.")
        time.sleep(2)
    raise RuntimeError("El Job de smoke agotó el plazo de 180 segundos.")


def check_cluster(state, lock):
    provider_env = read_environment(state / "investigator.env")
    if provider_env.get("GEMINI_API_KEY") or provider_env.get("ANTHROPIC_API_KEY"):
        raise ValueError("El smoke requiere proveedor sin configurar; no consumirá una API externa.")
    scripts = {path.name: path.read_text() for path in (DEPLOY / "kind/checks").glob("*.py")}
    apply_object(state, {"apiVersion": "v1", "kind": "ConfigMap", "data": scripts,
                        "metadata": {"name": "deployment-checks", "namespace": NAMESPACE}})
    kubectl(state, "-n", NAMESPACE, "delete", "job", "deployment-check", "--ignore-not-found")
    job = {"apiVersion": "batch/v1", "kind": "Job",
           "metadata": {"name": "deployment-check", "namespace": NAMESPACE},
           "spec": {"backoffLimit": 0, "activeDeadlineSeconds": 180, "template": {
               "metadata": {"labels": {"app": "deployment-check"}}, "spec": {
                   "restartPolicy": "Never", "automountServiceAccountToken": False,
                   "securityContext": {"runAsNonRoot": True, "runAsUser": 65532, "runAsGroup": 65532},
                   "containers": [{"name": "checks", "image": lock["mapping"]["python:3.12-slim"],
                       "command": ["python", "/checks/smoke.py", "--connectivity"],
                       "env": [{"name": "PYTHONDONTWRITEBYTECODE", "value": "1"}],
                       "securityContext": {"readOnlyRootFilesystem": True,
                                           "allowPrivilegeEscalation": False, "capabilities": {"drop": ["ALL"]}},
                       "resources": {"requests": {"cpu": "50m", "memory": "32Mi"},
                                     "limits": {"cpu": "500m", "memory": "128Mi"}},
                       "volumeMounts": [{"name": "scripts", "mountPath": "/checks", "readOnly": True}]}],
                   "volumes": [{"name": "scripts", "configMap": {"name": "deployment-checks"}}]}}}}
    apply_object(state, job)
    try:
        wait_checks(state)
    finally:
        result = kubectl(state, "-n", NAMESPACE, "logs", "job/deployment-check", capture_output=True, text=True)
        (state / "smoke-result.json").write_text(result.stdout)
        print(result.stdout.strip())
    probe = '''import json,urllib.request
data=json.load(urllib.request.urlopen('http://127.0.0.1:8000/health/dependencies',timeout=15))
expected={'get_case','get_analysis_evidence','find_domain_reports','get_report_details','find_related_cases','save_investigation_report'}
assert set(data['mcp_tools'])==expected and data['mcp_error'] is None
print('MCP: seis herramientas descubiertas mediante el Service interno.')
'''
    kubectl(state, "-n", NAMESPACE, "exec", "-i", "deployment/scamradar-investigator", "--", "python", "-",
            input=probe, text=True)
