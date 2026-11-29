"""Verificación acotada de autenticación, esquemas y persistencia de las tres bases."""
import json
import uuid

from database_client import database_client, resource, sql
from credentials import read_environment
from settings import NAMESPACE, kubectl, verify_owner, write_private

TABLES = {
    "analysis": ("accounts", "cases", "case_analyses", "analysis_jobs", "analysis_reports",
                 "outbox_events", "investigation_retries", "alembic_version"),
    "reports": ("reports", "report_reviews", "report_outbox", "__EFMigrationsHistory"),
    "tracking": ("subscriptions", "notifications", "processed_events", "processed_requests", "_prisma_migrations"),
}


def inspect_schema(state, service, password):
    tables = set(sql(state, service, "SELECT tablename FROM pg_tables WHERE schemaname='public';", password).splitlines())
    if not set(TABLES[service]).issubset(tables):
        raise RuntimeError(f"Faltan tablas o historial de migraciones en {service}.")
    foreign = set().union(*(set(names) for name, names in TABLES.items() if name != service))
    if tables & foreign:
        raise RuntimeError(f"Hay tablas de otro servicio en {service}.")
    history = TABLES[service][-1]
    condition = " WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL" if service == "tracking" else ""
    count = int(sql(state, service, f'SELECT count(*) FROM "{history}"{condition};', password))
    if count < 1:
        raise RuntimeError(f"El historial de migraciones de {service} está vacío.")
    return {"tables": sorted(tables), "migrations": count}


def restart_database(state, service):
    name = f"postgres-{service}"
    pod_before = resource(state, "pod", name + "-0")["metadata"]["uid"]
    volume_before = resource(state, "pvc", name + "-data")["metadata"]["uid"]
    kubectl(state, "-n", NAMESPACE, "rollout", "restart", "statefulset/" + name)
    kubectl(state, "-n", NAMESPACE, "rollout", "status", "statefulset/" + name, "--timeout=300s")
    pod_after = resource(state, "pod", name + "-0")["metadata"]["uid"]
    volume_after = resource(state, "pvc", name + "-data")["metadata"]["uid"]
    if pod_before == pod_after or volume_before != volume_after:
        raise RuntimeError(f"No se comprobó reemplazo de Pod conservando el PVC en {service}.")
    return {"previousPod": pod_before, "currentPod": pod_after, "pvc": volume_after}


def check_databases(state):
    verify_owner(state)
    (state / "database-result.json").unlink(missing_ok=True)
    credentials = {name: read_environment(state / f"{name}.env") for name in TABLES}
    passwords = [value["POSTGRES_PASSWORD"] for value in credentials.values()]
    if len(set(passwords)) != 3 or any(not value for value in passwords):
        raise ValueError("Las tres bases necesitan contraseñas no vacías y diferentes.")
    marker = uuid.uuid4().hex
    probe = "persistence_probe_" + marker
    evidence = {}
    for service in TABLES:
        password = credentials[service]["POSTGRES_PASSWORD"]
        endpoint = resource(state, "service", "postgres-" + service)["spec"]
        if endpoint["type"] != "ClusterIP" or endpoint.get("externalIPs"):
            raise RuntimeError(f"PostgreSQL de {service} tiene exposición externa.")
        job = resource(state, "job", service + "-migrate")
        if not any(item["type"] == "Complete" and item["status"] == "True"
                   for item in job.get("status", {}).get("conditions", [])):
            raise RuntimeError(f"La migración de {service} no está completa.")
        with database_client(state, service):
            identity = sql(state, service, "SELECT current_user || ':' || current_database();", password)
            expected = credentials[service]["POSTGRES_USER"] + ":" + credentials[service]["POSTGRES_DB"]
            if identity != expected:
                raise RuntimeError(f"La identidad de conexión no corresponde a {service}.")
            before = inspect_schema(state, service, password)
            for other, values in credentials.items():
                if other != service:
                    sql(state, service, "SELECT 1;", values["POSTGRES_PASSWORD"], rejected=True)
            sql(state, service, f"CREATE TABLE {probe} (value text PRIMARY KEY); INSERT INTO {probe} VALUES ('{marker}');", password)
            try:
                replacement = restart_database(state, service)
                if sql(state, service, f"SELECT value FROM {probe};", password) != marker:
                    raise RuntimeError(f"El dato escrito no sobrevivió al reemplazo en {service}.")
            finally:
                sql(state, service, f"DROP TABLE {probe};", password)
            if inspect_schema(state, service, password) != before:
                raise RuntimeError(f"Cambió el esquema o su historial al reiniciar {service}.")
        evidence[service] = {**before, **replacement, "foreignPasswordsRejected": 2, "persisted": True}
        print(f"{service}: migración, contraseña exclusiva y persistencia verificadas.")
    write_private(state / "database-result.json", json.dumps(evidence, indent=2))
    return evidence
