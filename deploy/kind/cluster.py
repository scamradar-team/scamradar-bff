"""Clúster local y único puerto GraphQL ligado al loopback del host."""
import json
from settings import NODE_IMAGE, kubectl, run, write_private, owner_identity, verify_owner


def ensure_cluster(state, settings, kind):
    clusters = run([kind, "get", "clusters"], capture_output=True, text=True).stdout.splitlines()
    if settings["cluster"] in clusters:
        if not (state / "kubeconfig").exists():
            raise ValueError("El clúster ya existe pero no pertenece a este estado local.")
        kubectl(state, "get", "nodes")
        return
    config = {"kind": "Cluster", "apiVersion": "kind.x-k8s.io/v1alpha4",
              "networking": {"apiServerAddress": "127.0.0.1"},
              "nodes": [{"role": "control-plane", "extraPortMappings": [
                  {"containerPort": 30080, "hostPort": settings["port"],
                   "listenAddress": "127.0.0.1", "protocol": "TCP"}]}]}
    write_private(state / "cluster.json", json.dumps(config, indent=2))
    run([kind, "create", "cluster", "--name", settings["cluster"], "--image", NODE_IMAGE,
         "--config", str(state / "cluster.json"), "--kubeconfig", str(state / "kubeconfig"), "--wait", "180s"])
    write_private(state / "owner.json", json.dumps(owner_identity(state, settings)))


def remove_cluster(state, settings, kind):
    if not (state / "kubeconfig").exists():
        raise ValueError("No hay kubeconfig propio; no se eliminará un clúster ajeno.")
    verify_owner(state)
    run([kind, "delete", "cluster", "--name", settings["cluster"],
         "--kubeconfig", str(state / "kubeconfig")])


def verify_exposure(state):
    result = kubectl(state, "get", "services", "-n", "scamradar", "-o", "json", capture_output=True, text=True)
    items = json.loads(result.stdout)["items"]
    external = [item["metadata"]["name"] for item in items if item["spec"]["type"] != "ClusterIP"]
    if external != ["scamradar-bff"]:
        raise ValueError("Hay una exposición externa distinta de la entrada GraphQL prevista.")
    print("Solo la entrada GraphQL tiene Service de acceso externo.")
