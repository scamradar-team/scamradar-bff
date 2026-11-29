"""Cliente psql temporal autorizado: usa DNS interno, TCP y secretos por stdin."""
from contextlib import contextmanager
import json
import shlex
from settings import NAMESPACE, kubectl


def resource(state, kind, name):
    result = kubectl(state, "-n", NAMESPACE, "get", kind, name, "-o", "json", capture_output=True, text=True)
    return json.loads(result.stdout)


def sql(state, service, statement, password, rejected=False):
    # La clave viaja por stdin; nunca queda en argumentos ni en mensajes de error.
    script = (f"export PGPASSWORD={shlex.quote(password)} PGCONNECT_TIMEOUT=5\n"
              f"psql -X -h postgres-{service} -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\" "
              "-v ON_ERROR_STOP=1 -At <<'SQL'\n" + statement + "\nSQL\n")
    result = kubectl(state, "-n", NAMESPACE, "exec", "-i", f"postgres-check-{service}", "--", "sh", "-s",
                     input=script, text=True, capture_output=True, check=False)
    if rejected:
        if result.returncode == 0 or "password authentication failed" not in result.stderr:
            raise RuntimeError(f"No se comprobó el rechazo de una contraseña ajena en {service}.")
    elif result.returncode:
        raise RuntimeError(f"La consulta PostgreSQL falló en {service}; revisa conexión y migraciones.")
    return result.stdout.strip()


@contextmanager
def database_client(state, service):
    name = f"postgres-check-{service}"
    image = resource(state, "statefulset", f"postgres-{service}")["spec"]["template"]["spec"]["containers"][0]["image"]
    pod = {"apiVersion": "v1", "kind": "Pod", "metadata": {
        "name": name, "namespace": NAMESPACE, "labels": {"app": service + "-migrate"}},
        "spec": {"restartPolicy": "Never", "activeDeadlineSeconds": 600, "terminationGracePeriodSeconds": 1,
                 "automountServiceAccountToken": False,
                 "securityContext": {"runAsNonRoot": True, "runAsUser": 65532, "runAsGroup": 65532},
                 "containers": [{"name": "psql", "image": image, "command": ["sleep", "600"],
                     "envFrom": [{"secretRef": {"name": f"scamradar-{service}-secrets"}}],
                     "resources": {"requests": {"cpu": "10m", "memory": "16Mi"},
                                   "limits": {"cpu": "200m", "memory": "64Mi"}},
                     "securityContext": {"readOnlyRootFilesystem": True, "allowPrivilegeEscalation": False,
                                         "capabilities": {"drop": ["ALL"]}}}]}}
    # create rechaza nombres existentes; nunca adopta ni elimina un Pod ajeno.
    kubectl(state, "create", "-f", "-", input=json.dumps(pod), text=True, capture_output=True)
    try:
        kubectl(state, "-n", NAMESPACE, "wait", "--for=condition=Ready", "pod/" + name, "--timeout=90s")
        yield
    finally:
        kubectl(state, "-n", NAMESPACE, "delete", "pod", name, "--wait=true", "--timeout=60s")
