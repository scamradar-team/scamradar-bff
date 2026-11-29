#!/usr/bin/env python3
"""Orquestación de Playwright contra un clúster kind dedicado y descartable."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kind"))
from settings import DEPLOY, run, require_tools, write_private
from profile import prepare_profile, require_profile
from provision import provision


def main():
    parser = argparse.ArgumentParser(description="Recorrido Playwright con servicios reales y proveedor simulado")
    parser.add_argument("command", choices=("prepare", "run", "down", "status"))
    parser.add_argument("--state", required=True)
    parser.add_argument("--cluster")
    parser.add_argument("--port", type=int)
    parser.add_argument("--source-ref", default="origin/main")
    parser.add_argument("--delete-data", action="store_true")
    args = parser.parse_args()
    state, settings, profile = prepare_profile(args.state, args.cluster, args.port)
    require_tools()
    if args.command == "prepare":
        if not profile["base_complete"]:
            run([sys.executable, str(DEPLOY / "kind/manage.py"), "up", "--state", str(state),
                 "--source-ref", args.source_ref], timeout=2400)
            profile["base_complete"] = True
            write_private(state / "e2e-profile.json", json.dumps(profile))
        require_profile(state)
        provision(state, json.loads((state / "images.lock.json").read_text()))
        print("Perfil preparado: servicios reales y proveedor del modelo simulado explícitamente.")
    elif args.command == "run":
        require_profile(state)
        from browser import run_browser
        run_browser(state, settings)
    else:
        require_profile(state, ready=False)
        command = [sys.executable, str(DEPLOY / "kind/manage.py"), args.command, "--state", str(state)]
        if args.command == "down":
            if not args.delete_data:
                raise ValueError("Eliminar este perfil destruye datos de prueba; confirma con --delete-data.")
            command.append("--delete-data")
        run(command, timeout=600)
        if args.command == "down":
            profile["base_complete"] = False
            write_private(state / "e2e-profile.json", json.dumps(profile))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        detail = str(error) if isinstance(error, (ValueError, RuntimeError)) else type(error).__name__
        print(f"La verificación E2E no terminó: {detail}", file=sys.stderr)
        raise SystemExit(1)
