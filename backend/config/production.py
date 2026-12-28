"""Production only. Use DJANGO_SETTINGS_MODULE=config.production."""
import os

from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F403

DEBUG = False
if not ALLOWED_HOSTS or any(
    not host or "*" in host or host.startswith(".") or "/" in host or ":" in host
    or host in {"localhost", "127.0.0.1"} for host in ALLOWED_HOSTS
):
    raise ImproperlyConfigured("Set DJANGO_ALLOWED_HOSTS to explicit production hostnames.")
if len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 5 or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("Generate a separate, random production DJANGO_SECRET_KEY.")
if not FIREBASE_PROJECT_ID:
    raise ImproperlyConfigured("Set FIREBASE_PROJECT_ID for production authentication.")

SECURE_SSL_REDIRECT = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
# Start with one hour. Increase only after verifying HTTPS and certificate renewal.
SECURE_HSTS_SECONDS = 3600
SECURE_REFERRER_POLICY = "same-origin"
# Only trust a proxy that removes client-supplied headers and sets its own.
if os.environ.get("TRAVIO_TRUST_HTTPS_PROXY") == "true":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# Uploads must persist across releases and stay behind the trip API.
if os.getenv("TRAVIO_MEDIA_ROOT"):
    MEDIA_ROOT = Path(os.environ["TRAVIO_MEDIA_ROOT"])
    if not MEDIA_ROOT.is_absolute():
        raise ImproperlyConfigured("TRAVIO_MEDIA_ROOT must be an absolute path.")

# The web client consumes JSON. Keep the developer API browser local.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
