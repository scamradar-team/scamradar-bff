"""Comprobaciones de descubrimiento DNS, TCP y herramientas MCP reales."""
import socket

from client import read_json, require

TARGETS = {"postgres-analysis": 5432, "postgres-reports": 5432,
           "postgres-tracking": 5432, "rabbitmq": 5672,
           "scamradar-analysis": 50051, "scamradar-reports": 8080,
           "scamradar-investigator": 8000, "scamradar-bff": 3000}
TOOLS = {"get_case", "get_analysis_evidence", "find_related_cases",
         "find_domain_reports", "get_report_details", "save_investigation_report"}


def check_connectivity(checks, all_ports=False):
    for host, port in TARGETS.items():
        require(bool(socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)),
                "No se pudo resolver un servicio interno")
        checks.append(f"dns:{host}")
        if all_ports or host == "scamradar-bff":
            with socket.create_connection((host, port), timeout=5):
                checks.append(f"tcp:{host}:{port}")


def check_mcp(url, checks):
    health = read_json(url)
    require(set(health.get("mcp_tools", [])) == TOOLS and health.get("mcp_error") is None,
            "El descubrimiento MCP no devolvió las seis herramientas esperadas")
    require(health.get("provider_state") == "not_configured" and health.get("status") == "degraded",
            "El entorno debe tener el proveedor externo sin configurar")
    checks.append("mcp_seis_herramientas_y_proveedor_sin_configurar")
