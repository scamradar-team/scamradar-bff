#!/usr/bin/env bash
# Verifica, dentro de la red integrada, que investigator descubre sus herramientas MCP por
# Streamable HTTP y alcanza analysis/reports. Uso: bash checks/mcp-check.sh /ruta/privada/integrado.env
set -euo pipefail
ENV_FILE=${1:?Indica el archivo de variables privado (ver integrated.env.example).}
cd "$(dirname "$0")/.."
PROJECT=${PROJECT:-scamradar-local}
docker compose --env-file "$ENV_FILE" -p "$PROJECT" -f compose.broker.yaml -f compose.tracking.yaml \
  -f compose.services.yaml exec -T investigator python - <<'PY'
import json, sys, urllib.request
body = json.load(urllib.request.urlopen("http://127.0.0.1:8000/health/dependencies", timeout=10))
print(json.dumps(body, indent=2, ensure_ascii=False))
expected = {"get_case", "get_analysis_evidence", "find_domain_reports", "get_report_details",
            "find_related_cases", "save_investigation_report"}
missing = expected - set(body.get("mcp_tools", []))
if missing:
    sys.exit(f"FALLA faltan herramientas MCP: {sorted(missing)}")
print("OK   herramientas MCP descubiertas por Streamable HTTP en la red integrada")
PY
