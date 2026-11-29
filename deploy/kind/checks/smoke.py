"""Entrada del smoke integral; emite exclusivamente un resultado JSON saneado."""
import argparse
import json
import os
import sys

from client import GraphQL
from connectivity import check_connectivity, check_mcp
from graphql_flow import run_graphql


def main():
    parser = argparse.ArgumentParser(description="Smoke de servicios reales en kind descartable")
    parser.add_argument("--connectivity", action="store_true", help="Verifica DNS interno y TCP del BFF")
    parser.add_argument("--connectivity-all", action="store_true", help="Verifica también TCP de datos")
    parser.add_argument("--mcp", action="store_true", help="Verifica salud MCP desde una red autorizada")
    args = parser.parse_args()
    checks = []
    stage = "conectividad"
    try:
        if args.connectivity or args.connectivity_all:
            check_connectivity(checks, args.connectivity_all)
        stage = "salud_mcp"
        if args.mcp:
            check_mcp(os.getenv("INVESTIGATOR_HEALTH_URL",
                               "http://scamradar-investigator:8000/health/dependencies"), checks)
        stage = "graphql"
        run_graphql(GraphQL(os.getenv("GRAPHQL_URL", "http://scamradar-bff:3000/graphql")), checks)
        print(json.dumps({"status": "ok", "checks": checks}, ensure_ascii=False))
        return 0
    except Exception:
        print(json.dumps({"status": "failed", "stage": stage, "checks": checks,
                          "message": "La comprobación no cumplió el contrato; revise los servicios del entorno."},
                         ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
