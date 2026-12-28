"""Exercise the production entry point without using local secrets or MySQL."""
import os
import secrets
import subprocess
import sys
from pathlib import Path

from django.test import SimpleTestCase


class ProductionTests(SimpleTestCase):
    def run_isolated(self, code, **changes):
        env = {
            **os.environ, "DJANGO_SETTINGS_MODULE": "config.production",
            "DJANGO_ALLOWED_HOSTS": "travio.example", "DJANGO_DEBUG": "true",
            "DJANGO_SECRET_KEY": secrets.token_urlsafe(64), "FIREBASE_PROJECT_ID": "demo-travio",
            "DB_NAME": "unused", "DB_USER": "unused", "DB_PASSWORD": "unused",
            "TRAVIO_TRUST_HTTPS_PROXY": "false", "TRAVIO_MEDIA_ROOT": "", **changes,
        }
        return subprocess.run(
            [sys.executable, "-c", code], env=env, cwd=Path(__file__).resolve().parents[1],
            capture_output=True, text=True, timeout=30,
        )

    def test_deployment_checks_and_transport(self):
        result = self.run_isolated("""
from config.wsgi import application
from django.conf import settings
from django.core.checks import run_checks
from django.test import Client
# A future host must verify all subdomains before opting into broader HSTS.
issues = run_checks(include_deployment_checks=True)
unexpected = [item for item in issues if item.id not in {"security.W005", "security.W021"}]
assert not unexpected, unexpected
assert not settings.DEBUG
client = Client(HTTP_HOST="travio.example")
path = "/api/health/"
assert client.get(path, HTTP_X_FORWARDED_PROTO="https").status_code == 301
response = client.get(path, secure=True)
assert response.json() == {"status": "ok"}
assert response["Strict-Transport-Security"] == "max-age=3600"
assert client.get(path, secure=True, HTTP_HOST="unknown.example").status_code == 400
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_reverse_proxy(self):
        result = self.run_isolated("""
from config.wsgi import application
from django.test import Client
client = Client(HTTP_HOST="travio.example")
assert client.get("/api/health/", HTTP_X_FORWARDED_PROTO="https").status_code == 200
""", TRAVIO_TRUST_HTTPS_PROXY="true")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_missing_configuration_stops_startup(self):
        for key, value in (("DJANGO_ALLOWED_HOSTS", "*"), ("DJANGO_SECRET_KEY", "short"),
                           ("FIREBASE_PROJECT_ID", "")):
            with self.subTest(key=key):
                result = self.run_isolated("import config.production", **{key: value})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(key, result.stderr)
