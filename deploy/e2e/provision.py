"""Fixtures explícitos del perfil E2E; los servicios, MCP y bases siguen siendo reales."""
import json

from settings import DEPLOY, NAMESPACE, kubectl
from resources import apply_object
from profile import ensure_test_credentials


def patch(state, resource, name, value):
    kubectl(state, "-n", NAMESPACE, "patch", resource, name, "--type=strategic", "-p", json.dumps(value))


def provision(state, lock):
    values = ensure_test_credentials(state)
    apply_object(state, {"apiVersion": "v1", "kind": "Secret", "type": "Opaque", "stringData": values,
                        "metadata": {"name": "e2e-users", "namespace": NAMESPACE}})
    source = state / "sources/investigator" / lock["sources"]["investigator"]["revision"]
    provider = (source / "tests/fake_provider.py").read_text()
    entry = (DEPLOY / "e2e/fixtures/investigator.py").read_text()
    apply_object(state, {"apiVersion": "v1", "kind": "ConfigMap",
                        "metadata": {"name": "e2e-provider", "namespace": NAMESPACE},
                        "data": {"__init__.py": "", "fake_provider.py": provider, "investigator.py": entry}})
    template = {"metadata": {"annotations": {"verification.scamradar/provider": "simulated"}}, "spec": {
        "containers": [{"name": "investigator", "command": ["python", "/verification/investigator.py"],
            "env": [{"name": "PYTHONPATH", "value": "/verification:/app"},
                    {"name": "E2E_PROVIDER_CONTROL_TOKEN", "valueFrom": {"secretKeyRef": {
                        "name": "e2e-users", "key": "E2E_PROVIDER_CONTROL_TOKEN"}}}],
            "volumeMounts": [{"name": "verification", "mountPath": "/verification", "readOnly": True}]}],
        "volumes": [{"name": "verification", "configMap": {"name": "e2e-provider", "items": [
            {"key": "investigator.py", "path": "investigator.py"},
            {"key": "__init__.py", "path": "tests/__init__.py"},
            {"key": "fake_provider.py", "path": "tests/fake_provider.py"}]}}]}}
    patch(state, "deployment", "scamradar-investigator", {"spec": {"template": template}})
    network = {"spec": {"ingress": [{"from": [{"podSelector": {"matchExpressions": [{
        "key": "app", "operator": "In", "values": ["bff", "scamradar-bff", "scamradar-investigator", "e2e-browser"]}]}}],
        "ports": [{"protocol": "TCP", "port": 8000}]}]}}
    kubectl(state, "-n", NAMESPACE, "patch", "networkpolicy", "scamradar-investigator-ingress",
            "--type=merge", "-p", json.dumps(network))
    patch(state, "configmap", "scamradar-bff-config", {"data": {"CORS_ORIGINS": "http://127.0.0.1:8080"}})
    kubectl(state, "-n", NAMESPACE, "rollout", "restart", "deployment/scamradar-bff")
    for name in ("investigator", "bff"):
        kubectl(state, "-n", NAMESPACE, "rollout", "status", "deployment/scamradar-" + name, "--timeout=180s")
    seed_administrator(state, lock)


def seed_administrator(state, lock):
    script = (DEPLOY.parent / "tests/integration/admin-fixture.py").read_text()
    apply_object(state, {"apiVersion": "v1", "kind": "ConfigMap", "data": {"admin-fixture.py": script},
                        "metadata": {"name": "e2e-admin-fixture", "namespace": NAMESPACE}})
    kubectl(state, "-n", NAMESPACE, "delete", "job", "e2e-admin-fixture", "--ignore-not-found")
    apply_object(state, {"apiVersion": "batch/v1", "kind": "Job",
        "metadata": {"name": "e2e-admin-fixture", "namespace": NAMESPACE},
        "spec": {"backoffLimit": 0, "activeDeadlineSeconds": 90, "template": {
            "metadata": {"labels": {"app": "analysis-migrate"}}, "spec": {
                "restartPolicy": "Never", "automountServiceAccountToken": False,
                "containers": [{"name": "fixture", "image": lock["mapping"]["scamradar-analysis:latest"],
                    "command": ["python", "/verification/admin-fixture.py"],
                    "envFrom": [{"secretRef": {"name": "scamradar-analysis-secrets"}}],
                    "env": [{"name": "PYTHONPATH", "value": "/service"},
                            {"name": "TEST_ADMIN_PASSWORD", "valueFrom": {"secretKeyRef": {
                                "name": "e2e-users", "key": "TEST_ADMIN_PASSWORD"}}}],
                    "resources": {"requests": {"cpu": "50m", "memory": "64Mi"},
                                  "limits": {"cpu": "500m", "memory": "256Mi"}},
                    "volumeMounts": [{"name": "scripts", "mountPath": "/verification", "readOnly": True}]}],
                "volumes": [{"name": "scripts", "configMap": {"name": "e2e-admin-fixture"}}]}}}})
    kubectl(state, "-n", NAMESPACE, "wait", "--for=condition=complete", "--timeout=90s", "job/e2e-admin-fixture")
