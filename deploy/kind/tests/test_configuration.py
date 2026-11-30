"""Regresión de credenciales, estado y resolución de versiones de los manifiestos."""
import json
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from credentials import SECRET_FILES, ensure_credentials, read_environment
from images import INFRASTRUCTURE
from resources import render_resources
from settings import REPOSITORY, prepare_state, verify_owner, require_tools


class ConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.state = Path(self.directory.name)

    def test_state_is_private_and_preserves_configuration(self):
        state, settings = prepare_state(self.state, "verification", 18080, 18081)
        self.assertEqual(stat.S_IMODE(state.stat().st_mode), 0o700)
        self.assertEqual(prepare_state(state)[1], settings)
        with self.assertRaises(ValueError):
            prepare_state(state, port=19000)

    def test_state_inside_checkout_is_rejected(self):
        with self.assertRaises(ValueError):
            prepare_state(REPOSITORY / "credentials-private")

    def test_invalid_cluster_and_ports_are_rejected(self):
        for cluster, port, web in (("../invalid", 3000, 5173), ("valid", 80, 5173),
                                   ("valid", 3000, 3000)):
            with self.subTest(cluster=cluster, port=port, web=web):
                with tempfile.TemporaryDirectory() as path:
                    with self.assertRaises(ValueError):
                        prepare_state(path, cluster, port, web)

    def test_database_credentials_are_distinct(self):
        ensure_credentials(self.state)
        databases = [read_environment(self.state / f"{name}.env")
                     for name in ("analysis", "reports", "tracking")]
        self.assertEqual(len({item["POSTGRES_PASSWORD"] for item in databases}), 3)
        for item in databases:
            self.assertIn(item["POSTGRES_PASSWORD"], item["DATABASE_URL"])

    def test_credentials_link_only_expected_service_tokens(self):
        ensure_credentials(self.state)
        env = {key: read_environment(self.state / key) for key in SECRET_FILES.values()}
        self.assertEqual(env["bff.env"]["ACCOUNTS_INTERNAL_TOKEN"], env["analysis.env"]["INTERNAL_AUTH_TOKEN"])
        self.assertEqual(env["bff.env"]["REPORTS_INTERNAL_TOKEN"], env["reports.env"]["REPORTS_INTERNAL_TOKEN"])
        self.assertEqual(env["bff.env"]["INVESTIGATOR_INTERNAL_TOKEN"], env["investigator.env"]["BFF_INTERNAL_TOKEN"])
        self.assertEqual(env["investigator.env"]["ANTHROPIC_API_KEY"], "")
        self.assertEqual(env["investigator.env"]["GEMINI_API_KEY"], "")

    def test_reapplying_does_not_rotate_persistent_database_credentials(self):
        ensure_credentials(self.state)
        previous = {name: (self.state / name).read_bytes() for name in SECRET_FILES.values()}
        ensure_credentials(self.state)
        for name, value in previous.items():
            self.assertEqual((self.state / name).read_bytes(), value)
            self.assertEqual(stat.S_IMODE((self.state / name).stat().st_mode), 0o600)

    def test_partial_credentials_fail_without_overwriting(self):
        path = self.state / "analysis.env"
        path.write_text("preservar")
        with self.assertRaises(ValueError):
            ensure_credentials(self.state)
        self.assertEqual(path.read_text(), "preservar")

    def test_all_images_are_resolved_before_apply(self):
        mapping = dict(INFRASTRUCTURE)
        for name in ("bff", "analysis", "reports", "tracking", "investigator"):
            mapping[f"scamradar-{name}:latest"] = f"scamradar-{name}:kind-revision"
        for phase in ("configuration", "infrastructure", "migrations", "applications"):
            text = render_resources(phase, mapping)
            self.assertNotIn(":latest", text)
        self.assertIn("nodePort: 30080", render_resources("applications", mapping))

    def test_unknown_application_image_fails_closed(self):
        with self.assertRaises(ValueError):
            render_resources("applications", INFRASTRUCTURE)

    def test_cluster_replacement_or_kubeconfig_change_is_rejected(self):
        prepare_state(self.state, "verification")
        recorded = {"container": "original", "kubeconfig": "original"}
        (self.state / "owner.json").write_text(json.dumps(recorded))
        for changed in ({"container": "replacement", "kubeconfig": "original"},
                        {"container": "original", "kubeconfig": "changed"}):
            with patch("settings.owner_identity", return_value=changed):
                with self.assertRaises(ValueError):
                    verify_owner(self.state)

    def test_existing_owned_cluster_can_be_reused(self):
        _, settings = prepare_state(self.state, "verification")
        identity = {"container": "original", "kubeconfig": "original"}
        (self.state / "owner.json").write_text(json.dumps(identity))
        with patch("settings.owner_identity", return_value=identity):
            self.assertEqual(verify_owner(self.state), settings)

    def test_kubectl_must_be_compatible_with_pinned_server(self):
        for minor, accepted in (("34", False), ("36", True), ("37", True), ("38", True), ("39", False)):
            result = SimpleNamespace(stdout=json.dumps({"clientVersion": {"major": "1", "minor": minor}}))
            with patch("settings.shutil.which", return_value="/tools/command"), patch("settings.run", return_value=result):
                if accepted:
                    self.assertTrue(require_tools())
                else:
                    with self.assertRaises(ValueError):
                        require_tools()


if __name__ == "__main__":
    unittest.main()
