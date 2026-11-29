"""Controles del entorno descartable y del saneamiento de la evidencia."""
import json
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent / "kind"))
from profile import prepare_profile, ensure_test_credentials, require_profile
from evidence import sanitize
from browser_job import browser_job


class ProfileTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.state = Path(self.directory.name)

    def test_existing_normal_state_is_never_adopted(self):
        (self.state / "settings.json").write_text("{}")
        with self.assertRaises(ValueError):
            prepare_profile(self.state)

    def test_new_profile_is_explicit_and_dedicated(self):
        state, settings, profile = prepare_profile(self.state)
        self.assertEqual(settings["cluster"], "scamradar-e2e")
        self.assertEqual(profile, {"profile": "playwright-disposable", "base_complete": False})
        self.assertEqual(stat.S_IMODE((state / "e2e-profile.json").stat().st_mode), 0o600)

    def test_credentials_persist_without_rotation(self):
        first = ensure_test_credentials(self.state)
        self.assertEqual(ensure_test_credentials(self.state), first)
        self.assertEqual(first["E2E_ADMIN_PASSWORD"], first["TEST_ADMIN_PASSWORD"])
        self.assertNotEqual(first["E2E_ADMIN_PASSWORD"], first["E2E_PROVIDER_CONTROL_TOKEN"])
        self.assertEqual(stat.S_IMODE((self.state / "e2e.env").stat().st_mode), 0o600)

    def test_partial_profile_can_be_removed_but_cannot_run_browser(self):
        prepare_profile(self.state)
        with patch("profile.verify_owner", return_value={"cluster": "scamradar-e2e"}):
            self.assertEqual(require_profile(self.state, ready=False)["cluster"], "scamradar-e2e")
            with self.assertRaises(ValueError):
                require_profile(self.state)

    def test_logs_remove_admin_control_passwords_and_jwt(self):
        values = {"E2E_ADMIN_PASSWORD": "private-admin", "E2E_PROVIDER_CONTROL_TOKEN": "private-control"}
        text = "private-admin private-control E2e!12345678-1234-1234-1234-123456789abc eyJabc.abc.sig"
        clean = sanitize(text, values)
        for secret in ("private-admin", "private-control", "E2e!12345678", "eyJabc.abc.sig"):
            self.assertNotIn(secret, clean)

    def test_browser_uses_loopback_without_security_bypass(self):
        job = browser_job({"web": "web:revision", "browser": "browser:revision"})
        spec = job["spec"]["template"]["spec"]
        self.assertFalse(spec["automountServiceAccountToken"])
        self.assertEqual(spec["initContainers"][0]["restartPolicy"], "Always")
        env = {item["name"]: item["value"] for item in spec["containers"][0]["env"]}
        self.assertEqual(env["E2E_BASE_URL"], "http://127.0.0.1:8080")
        self.assertNotIn("unsafely", json.dumps(job))


if __name__ == "__main__":
    unittest.main()
