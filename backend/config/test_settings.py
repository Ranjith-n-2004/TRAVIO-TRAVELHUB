"""Optional isolated test database for API integration tests."""
from django.db.backends.signals import connection_created
from django.dispatch import receiver

from .settings import *  # noqa: F403


DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}


@receiver(connection_created)
def register_uid_collation(sender, connection, **kwargs):
    # SQLite needs a local equivalent of MySQL's case-sensitive Firebase UID collation.
    if connection.vendor == "sqlite":
        connection.connection.create_collation("utf8mb4_bin", lambda a, b: (a > b) - (a < b))
