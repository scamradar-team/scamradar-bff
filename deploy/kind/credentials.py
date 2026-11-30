"""Credenciales locales independientes; se conservan al reaplicar sobre los mismos PVC."""
import secrets
from settings import write_private

SECRET_FILES = {
    "scamradar-analysis-secrets": "analysis.env",
    "scamradar-reports-secrets": "reports.env",
    "scamradar-tracking-secrets": "tracking.env",
    "scamradar-tracking-broker": "tracking-broker.env",
    "scamradar-rabbitmq-secrets": "rabbitmq.env",
    "scamradar-investigator-secrets": "investigator.env",
    "scamradar-bff-secrets": "bff.env",
}


def ensure_credentials(state):
    paths = [state / name for name in SECRET_FILES.values()]
    if all(path.exists() for path in paths):
        for path in paths:
            path.chmod(0o600)
        return
    if any(path.exists() for path in paths):
        raise ValueError("Faltan archivos de credenciales; no se rotarán claves parcialmente.")
    keys = {name: secrets.token_hex(32) for name in
            ("analysis", "reports", "tracking", "broker", "accounts", "reports_rpc", "mcp", "rest", "jwt")}
    broker_url = f"amqp://scamradar:{keys['broker']}@rabbitmq:5672"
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
    values["analysis.env"].update(INTERNAL_AUTH_TOKEN=keys["accounts"], RABBITMQ_URL=broker_url)
    values["reports.env"].update(REPORTS_INTERNAL_TOKEN=keys["reports_rpc"],
                                  RABBITMQ_USER="scamradar", RABBITMQ_PASSWORD=keys["broker"])
    values["tracking-broker.env"] = {"RABBITMQ_URL": broker_url}
    values["rabbitmq.env"] = {"RABBITMQ_DEFAULT_USER": "scamradar", "RABBITMQ_DEFAULT_PASS": keys["broker"]}
    values["investigator.env"] = {"MCP_INTERNAL_TOKEN": keys["mcp"], "BFF_INTERNAL_TOKEN": keys["rest"],
                                  "ANALYSIS_INTERNAL_TOKEN": keys["accounts"],
                                  "GEMINI_API_KEY": "", "ANTHROPIC_API_KEY": ""}
    values["bff.env"] = {"JWT_SECRET": keys["jwt"], "ACCOUNTS_INTERNAL_TOKEN": keys["accounts"],
                          "REPORTS_INTERNAL_TOKEN": keys["reports_rpc"],
                          "INVESTIGATOR_INTERNAL_TOKEN": keys["rest"], "TRACKING_AMQP_URL": broker_url}
    for name, pairs in values.items():
        write_private(state / name, "".join(f"{key}={value}\n" for key, value in pairs.items()))


def read_environment(path):
    values = {}
    for line in path.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            key, value = line.split("=", 1)
            values[key] = value
    return values
