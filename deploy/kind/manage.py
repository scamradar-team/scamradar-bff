#!/usr/bin/env python3
"""Entrada de operación local: crear, desplegar, comprobar y retirar el entorno kind."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
from settings import DEPLOY, NAMESPACE, kubectl, prepare_state, require_tools, run, verify_owner
from cluster import ensure_cluster, remove_cluster, verify_exposure
from credentials import ensure_credentials
from images import build_images, load_images
from resources import deploy
from checks_runner import check_cluster
from database_checks import check_databases


def web(state, settings, start=True):
    environment = {**os.environ, "SCAMRADAR_GRAPHQL_URL": f"http://127.0.0.1:{settings['port']}/graphql",
                   "SCAMRADAR_WEB_PORT": str(settings["web_port"])}
    command = ["docker", "compose", "-p", settings["cluster"] + "-web", "-f", str(DEPLOY / "kind/web.compose.yaml")]
    run(command + (["up", "--build", "-d", "--wait"] if start else ["down"]), env=environment, timeout=1200)


def main():
    parser = argparse.ArgumentParser(description="Despliegue integrado local de ScamRadar")
    parser.add_argument("command", choices=("up", "check", "databases", "status", "web", "down"))
    parser.add_argument("--state", default=str(Path.home() / ".local/state/scamradar-kind"))
    parser.add_argument("--cluster")
    parser.add_argument("--port", type=int)
    parser.add_argument("--web-port", type=int)
    parser.add_argument("--source-ref", default="origin/main")
    parser.add_argument("--delete-data", action="store_true")
    args = parser.parse_args()
    state, settings = prepare_state(args.state, args.cluster, args.port, args.web_port)
    kind = require_tools()
    if args.command == "up":
        ensure_credentials(state)
        ensure_cluster(state, settings, kind)
        lock = build_images(state, args.source_ref)
        load_images(state, settings, kind, lock)
        deploy(state, settings, lock)
        verify_exposure(state)
        check_cluster(state, lock)
        print(f"GraphQL disponible en http://127.0.0.1:{settings['port']}/graphql")
    elif args.command == "check":
        verify_exposure(state)
        check_cluster(state, json.loads((state / "images.lock.json").read_text()))
    elif args.command == "databases":
        check_databases(state)
    elif args.command == "status":
        kubectl(state, "-n", NAMESPACE, "get", "pods,svc,pvc,jobs")
    elif args.command == "web":
        verify_owner(state)
        web(state, settings)
        print(f"Web disponible en http://127.0.0.1:{settings['web_port']}")
    elif args.command == "down":
        if not args.delete_data:
            raise ValueError("Eliminar el clúster destruye sus PVC; repite con --delete-data si corresponde.")
        verify_owner(state)
        web(state, settings, False)
        remove_cluster(state, settings, kind)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        detail = str(error) if isinstance(error, (ValueError, RuntimeError)) else type(error).__name__
        print(f"No se completó el despliegue: {detail}. Revisa los logs y la guía kind.", file=sys.stderr)
        raise SystemExit(1)
