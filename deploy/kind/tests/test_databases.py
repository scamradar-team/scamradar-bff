"""Regresión de falsos positivos, aislamiento y conservación de PVC."""
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from database_checks import TABLES, check_databases, inspect_schema, restart_database
from database_client import database_client, sql
from settings import run


class DatabaseTests(unittest.TestCase):
    def test_process_runner_can_inspect_expected_failures(self):
        with patch("settings.subprocess.run") as call:
            run(["probe"], check=False)
            self.assertFalse(call.call_args.kwargs["check"])

    def test_temporary_client_is_removed_after_failure(self):
        image = {"spec": {"template": {"spec": {"containers": [{"image": "postgres:version"}]}}}}
        with patch("database_client.resource", return_value=image), patch("database_client.kubectl") as call:
            with self.assertRaises(RuntimeError):
                with database_client(Path("/state"), "analysis"):
                    raise RuntimeError("fallo de comprobación")
        self.assertIn("delete", call.call_args.args)

    def test_existing_client_is_neither_adopted_nor_deleted(self):
        image = {"spec": {"template": {"spec": {"containers": [{"image": "postgres:version"}]}}}}
        with patch("database_client.resource", return_value=image), \
                patch("database_client.kubectl", side_effect=RuntimeError("nombre existente")) as call:
            with self.assertRaises(RuntimeError):
                with database_client(Path("/state"), "analysis"):
                    self.fail("No debe adoptar el Pod existente")
            self.assertEqual(call.call_count, 1)

    def test_missing_persisted_marker_fails_and_cleans_probe(self):
        values = [{"POSTGRES_PASSWORD": name, "POSTGRES_USER": name, "POSTGRES_DB": name} for name in TABLES]
        resources = [{"spec": {"type": "ClusterIP"}},
                     {"status": {"conditions": [{"type": "Complete", "status": "True"}]}}]
        with tempfile.TemporaryDirectory() as path, patch("database_checks.verify_owner"), \
                patch("database_checks.read_environment", side_effect=values), \
                patch("database_checks.resource", side_effect=resources), \
                patch("database_checks.database_client"), patch("database_checks.inspect_schema"), \
                patch("database_checks.restart_database"), \
                patch("database_checks.sql", side_effect=["analysis:analysis", "", "", "", "lost", ""]) as call:
            with self.assertRaisesRegex(RuntimeError, "no sobrevivió"):
                check_databases(Path(path))
            self.assertIn("DROP TABLE persistence_probe_", call.call_args.args[2])
            self.assertFalse((Path(path) / "database-result.json").exists())

    def test_sql_uses_tcp_and_keeps_password_out_of_arguments(self):
        with patch("database_client.kubectl", return_value=SimpleNamespace(returncode=0, stdout="1\n")) as call:
            self.assertEqual(sql(Path("/state"), "analysis", "SELECT 1;", "private'password"), "1")
        self.assertNotIn("private", str(call.call_args.args))
        self.assertIn("-h postgres-analysis", call.call_args.kwargs["input"])
        self.assertIn("PGCONNECT_TIMEOUT=5", call.call_args.kwargs["input"])

    def test_rejection_requires_password_authentication_failure(self):
        for code, stderr, accepted in ((0, "", False), (1, "connection refused", False),
                                       (2, "password authentication failed for user", True)):
            with self.subTest(code=code, stderr=stderr):
                result = SimpleNamespace(returncode=code, stdout="", stderr=stderr)
                with patch("database_client.kubectl", return_value=result):
                    if accepted:
                        sql(Path("/state"), "reports", "SELECT 1;", "secret", rejected=True)
                    else:
                        with self.assertRaises(RuntimeError):
                            sql(Path("/state"), "reports", "SELECT 1;", "secret", rejected=True)

    def test_sql_failure_does_not_expose_stderr(self):
        result = SimpleNamespace(returncode=1, stdout="", stderr="sensitive connection details")
        with patch("database_client.kubectl", return_value=result):
            with self.assertRaises(RuntimeError) as error:
                sql(Path("/state"), "reports", "SELECT 1;", "secret")
        self.assertNotIn("sensitive", str(error.exception))

    def test_missing_foreign_or_unmigrated_schema_fails(self):
        own = "\n".join(TABLES["analysis"])
        for tables, count in (("accounts", "1"), (own + "\nreports", "1"), (own, "0")):
            with patch("database_checks.sql", side_effect=[tables, count]):
                with self.assertRaises(RuntimeError):
                    inspect_schema(Path("/state"), "analysis", "secret")

    def test_schema_requires_applied_prisma_migrations(self):
        with patch("database_checks.sql", side_effect=["\n".join(TABLES["tracking"]), "2"]) as call:
            self.assertEqual(inspect_schema(Path("/state"), "tracking", "secret")["migrations"], 2)
        self.assertIn("finished_at IS NOT NULL AND rolled_back_at IS NULL", call.call_args.args[2])

    def test_restart_requires_changed_pod_and_unchanged_volume(self):
        for pod, volume, accepted in (("new", "volume", True), ("old", "volume", False), ("new", "lost", False)):
            values = [{"metadata": {"uid": item}} for item in ("old", "volume", pod, volume)]
            with patch("database_checks.resource", side_effect=values), patch("database_checks.kubectl"):
                if accepted:
                    self.assertEqual(restart_database(Path("/state"), "analysis")["pvc"], "volume")
                else:
                    with self.assertRaises(RuntimeError):
                        restart_database(Path("/state"), "analysis")

    def test_duplicate_credentials_stop_before_modifying_cluster(self):
        with patch("database_checks.verify_owner"), patch("database_checks.read_environment",
                return_value={"POSTGRES_PASSWORD": "shared"}), patch("database_checks.resource") as call:
            with self.assertRaises(ValueError):
                check_databases(Path("/state"))
            call.assert_not_called()

    def test_foreign_cluster_is_rejected_before_reading_credentials(self):
        with patch("database_checks.verify_owner", side_effect=ValueError("otro clúster")), \
                patch("database_checks.read_environment") as call:
            with self.assertRaises(ValueError):
                check_databases(Path("/state"))
            call.assert_not_called()


if __name__ == "__main__":
    unittest.main()
