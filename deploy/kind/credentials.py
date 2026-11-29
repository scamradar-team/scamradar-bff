"""Credenciales locales independientes; se conservan al reaplicar sobre los mismos PVC."""
import json
from pathlib import Path
import secrets
import sys
from settings import write_private

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "rabbitmq"))
from definitions import SERVICE_PERMISSIONS, build_definitions  # noqa: E402

SECRET_FILES = {
    "scamradar-analysis-secrets": "analysis.env",
    "scamradar-reports-secrets": "reports.env",
    "scamradar-tracking-secrets": "tracking.env",
    "scamradar-tracking-broker": "tracking-broker.env",
    "scamradar-rabbitmq-secrets": "rabbitmq.env",
    "scamradar-investigator-secrets": "investigator.env",
    "scamradar-bff-secrets": "bff.env",
}
# Secret de archivos (no variables): definiciones de usuarios y permisos del broker.
DEFINITIONS_SECRET = "scamradar-rabbitmq-definitions"
DEFINITIONS_FILE = "rabbitmq-definitions.json"
DEFINITIONS_CONF = Path(__file__).resolve().parents[1] / "rabbitmq/20-definitions.conf"


def ensure_credentials(state):
    paths = [state / name for name in (*SECRET_FILES.values(), DEFINITIONS_FILE)]
    if all(path.exists() for path in paths):
        for path in paths:
            path.chmod(0o600)
        return
    if any(path.exists() for path in paths):
        raise ValueError("Faltan archivos de credenciales; no se rotarán claves parcialmente.")
    keys = {name: secrets.token_hex(32) for name in
            ("analysis", "reports", "tracking", "broker", "accounts", "reports_rpc", "mcp", "rest", "jwt")}
    amqp = {name: secrets.token_hex(32) for name in SERVICE_PERMISSIONS}
    broker_url = {name: f"amqp://{name}:{amqp[name]}@rabbitmq:5672" for name in SERVICE_PERMISSIONS}
    values = {}
    for service, user, database, driver in (
        ("analysis", "analysis_user", "scamradar_analysis", "postgresql+psycopg2"),
        ("reports", "reports_user", "scamradar_reports", "postgresql"),
        ("tracking", "tracking", "tracking", "postgresql"),
    ):
        values[f"{service}.env"] = {
            "POSTGRES_USER": user, "POSTGRES_PASSWORD": keys[service], "POSTGRES_DB": database,
            "DATABASE_URL": f"{driver}://{user}:{keys[service]}@postgres-{service}:5432/{database}",
        }
    values["analysis.env"].update(INTERNAL_AUTH_TOKEN=keys["accounts"], RABBITMQ_URL=broker_url["analysis"])
    values["reports.env"].update(REPORTS_INTERNAL_TOKEN=keys["reports_rpc"],
                                  RABBITMQ_USER="reports", RABBITMQ_PASSWORD=amqp["reports"])
    values["tracking-broker.env"] = {"RABBITMQ_URL": broker_url["tracking"]}
    values["rabbitmq.env"] = {"RABBITMQ_DEFAULT_USER": "scamradar", "RABBITMQ_DEFAULT_PASS": keys["broker"]}
    values["investigator.env"] = {"MCP_INTERNAL_TOKEN": keys["mcp"], "BFF_INTERNAL_TOKEN": keys["rest"],
                                  "ANALYSIS_INTERNAL_TOKEN": keys["accounts"], "ANTHROPIC_API_KEY": ""}
    values["bff.env"] = {"JWT_SECRET": keys["jwt"], "ACCOUNTS_INTERNAL_TOKEN": keys["accounts"],
                          "REPORTS_INTERNAL_TOKEN": keys["reports_rpc"],
                          "INVESTIGATOR_INTERNAL_TOKEN": keys["rest"], "TRACKING_AMQP_URL": broker_url["bff"]}
    for name, pairs in values.items():
        write_private(state / name, "".join(f"{key}={value}\n" for key, value in pairs.items()))
    # La cuenta «scamradar» queda solo para operación y diagnóstico; los servicios usan la suya.
    document = build_definitions("scamradar", keys["broker"], amqp)
    write_private(state / DEFINITIONS_FILE, json.dumps(document, indent=2) + "\n")


def definitions_secret(state):
    """Datos del Secret montado en RabbitMQ: definiciones y la línea load_definitions."""
    return {"definitions.json": (state / DEFINITIONS_FILE).read_text(),
            "20-definitions.conf": DEFINITIONS_CONF.read_text()}


def read_environment(path):
    values = {}
    for line in path.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            key, value = line.split("=", 1)
            values[key] = value
    return values
