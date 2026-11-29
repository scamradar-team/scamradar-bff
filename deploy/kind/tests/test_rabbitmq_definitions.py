"""Usuarios de RabbitMQ por servicio: hash compatible, permisos mínimos y credenciales separadas."""
import base64
import hashlib
import json
from pathlib import Path
import re
import stat
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from credentials import DEFINITIONS_FILE, definitions_secret, ensure_credentials, read_environment
from definitions import SERVICE_PERMISSIONS, build_definitions, hash_password

PASSWORDS = {name: f"clave-{name}-de-prueba" for name in SERVICE_PERMISSIONS}


def allows(document, user, kind, resource):
    entry = next(item for item in document["permissions"] if item["user"] == user)
    return re.search(entry[kind], resource) is not None


class RabbitDefinitionsTests(unittest.TestCase):
    def test_hash_matches_rabbitmq_sha256_format(self):
        salt = b"\x01\x02\x03\x04"
        raw = base64.b64decode(hash_password("secreto", salt))
        self.assertEqual(raw[:4], salt)
        self.assertEqual(raw[4:], hashlib.sha256(salt + b"secreto").digest())

    def test_definitions_never_contain_plain_passwords(self):
        text = json.dumps(build_definitions("scamradar", "clave-admin-de-prueba", PASSWORDS))
        for password in [*PASSWORDS.values(), "clave-admin-de-prueba"]:
            self.assertNotIn(password, text)

    def test_only_publishers_write_events_and_only_bff_writes_rpc(self):
        document = build_definitions("scamradar", "clave-admin-de-prueba", PASSWORDS)
        for user in SERVICE_PERMISSIONS:
            with self.subTest(user=user):
                self.assertEqual(allows(document, user, "write", "scamradar.events"), user in ("analysis", "reports"))
                self.assertEqual(allows(document, user, "write", "scamradar.rpc"), user == "bff")
                self.assertEqual(allows(document, user, "read", "tracking.events"), user == "tracking")
        self.assertTrue(allows(document, "bff", "read", "amq.gen-Xk2"))
        self.assertTrue(allows(document, "tracking", "write", "amq.default"))
        self.assertFalse(allows(document, "bff", "write", "amq.default"))

    def test_repeated_or_short_passwords_are_rejected(self):
        with self.assertRaises(ValueError):
            build_definitions("scamradar", PASSWORDS["bff"], PASSWORDS)
        with self.assertRaises(ValueError):
            build_definitions("scamradar", "corta", PASSWORDS)
        with self.assertRaises(ValueError):
            build_definitions("scamradar", "clave-admin-de-prueba", {"bff": PASSWORDS["bff"]})

    def test_kind_credentials_use_one_user_per_service(self):
        with tempfile.TemporaryDirectory() as path:
            state = Path(path)
            ensure_credentials(state)
            urls = {
                "analysis": read_environment(state / "analysis.env")["RABBITMQ_URL"],
                "tracking": read_environment(state / "tracking-broker.env")["RABBITMQ_URL"],
                "bff": read_environment(state / "bff.env")["TRACKING_AMQP_URL"],
            }
            for user, url in urls.items():
                self.assertTrue(url.startswith(f"amqp://{user}:"), user)
            self.assertEqual(read_environment(state / "reports.env")["RABBITMQ_USER"], "reports")
            self.assertEqual(len({url.split("@")[0] for url in urls.values()}), 3)
            self.assertEqual(stat.S_IMODE((state / DEFINITIONS_FILE).stat().st_mode), 0o600)
            secret = definitions_secret(state)
            users = {item["name"] for item in json.loads(secret["definitions.json"])["users"]}
            self.assertEqual(users, {"scamradar", *SERVICE_PERMISSIONS})
            self.assertIn("load_definitions = /etc/rabbitmq/definitions.json", secret["20-definitions.conf"])


if __name__ == "__main__":
    unittest.main()
