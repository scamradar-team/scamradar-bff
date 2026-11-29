"""Consolidación de manifiestos aportados sin modificar los recursos originales."""
import json
import re
from settings import DEPLOY, NAMESPACE, kubectl
from credentials import DEFINITIONS_SECRET, SECRET_FILES, definitions_secret, read_environment


def render_resources(phase, mapping):
    inventory = json.loads((DEPLOY / "kind/resources.json").read_text())
    def replace_image(match):
        original = match.group(2)
        if original in mapping:
            return match.group(1) + mapping[original]
        if "@sha256:" in original:
            return match.group(0)
        raise ValueError(f"La imagen no tiene una versión consolidada: {original}")
    documents = []
    for relative in inventory[phase]:
        text = (DEPLOY / relative).read_text()
        documents.append(re.sub(r"(?m)^(\s*image:\s*)(\S+)\s*$", replace_image, text))
    return "\n---\n".join(documents)


def apply_object(state, value):
    kubectl(state, "apply", "-f", "-", input=json.dumps(value), text=True)


def configure(state, settings):
    apply_object(state, {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": NAMESPACE}})
    for name, filename in SECRET_FILES.items():
        apply_object(state, {"apiVersion": "v1", "kind": "Secret", "type": "Opaque",
                            "metadata": {"name": name, "namespace": NAMESPACE},
                            "stringData": read_environment(state / filename)})
    apply_object(state, {"apiVersion": "v1", "kind": "Secret", "type": "Opaque",
                        "metadata": {"name": DEFINITIONS_SECRET, "namespace": NAMESPACE},
                        "stringData": definitions_secret(state)})
    origins = ",".join(f"http://{host}:{settings['web_port']}" for host in ("127.0.0.1", "localhost"))
    data = {
        "NODE_ENV": "development", "PORT": "3000", "CORS_ORIGINS": origins,
        "JWT_ISSUER": "scamradar-bff", "JWT_AUDIENCE": "scamradar-web", "JWT_TTL_SECONDS": "900",
        "ACCOUNTS_PROTO_PATH": "/app/contracts/grpc/analysis.proto",
        "ACCOUNTS_GRPC_TARGET": "scamradar-analysis:50051", "ACCOUNTS_ALLOW_INSECURE": "true",
        "REPORTS_GRPC_TARGET": "scamradar-reports:8080", "REPORTS_ALLOW_INSECURE": "true",
        "INVESTIGATOR_URL": "http://scamradar-investigator:8000", "TRACKING_RPC_TIMEOUT_MS": "5000",
    }
    apply_object(state, {"apiVersion": "v1", "kind": "ConfigMap", "data": data,
                        "metadata": {"name": "scamradar-bff-config", "namespace": NAMESPACE}})


def apply_phase(state, phase, mapping):
    kubectl(state, "apply", "-f", "-", input=render_resources(phase, mapping), text=True)


def deploy(state, settings, lock):
    configure(state, settings)
    apply_phase(state, "configuration", lock["mapping"])
    apply_phase(state, "infrastructure", lock["mapping"])
    for name in ("postgres-analysis", "postgres-reports", "postgres-tracking", "rabbitmq"):
        kubectl(state, "-n", NAMESPACE, "rollout", "status", f"statefulset/{name}", "--timeout=300s")
    for name in ("analysis-migrate", "reports-migrate", "tracking-migrate"):
        kubectl(state, "-n", NAMESPACE, "delete", "job", name, "--ignore-not-found")
    apply_phase(state, "migrations", lock["mapping"])
    for name in ("analysis-migrate", "reports-migrate", "tracking-migrate"):
        kubectl(state, "-n", NAMESPACE, "wait", "--for=condition=complete", "--timeout=300s", f"job/{name}")
    apply_phase(state, "applications", lock["mapping"])
    for name in ("analysis", "reports", "tracking", "investigator", "bff"):
        kubectl(state, "-n", NAMESPACE, "rollout", "status", f"deployment/scamradar-{name}", "--timeout=300s")
