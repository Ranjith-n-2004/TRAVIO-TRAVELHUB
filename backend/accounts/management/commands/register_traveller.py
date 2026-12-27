from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.models import User
from ..firebase_client import sign_in


class Command(BaseCommand):
    help = "Register a verified Firebase account in the configured local database."

    def handle(self, *args, **options):
        login = sign_in()

        # Run the real Django route in this process. No separate server is needed.
        # Outside the test runner this writes to the configured MySQL database.
        response = Client(HTTP_HOST="localhost").post(
            reverse("register"),
            HTTP_AUTHORIZATION="Bearer " + login["idToken"],
        )
        if response.status_code not in (200, 201):
            detail = response.data.get("detail") if hasattr(response, "data") else None
            raise CommandError(f"HTTP {response.status_code}: {detail or 'Registration failed.'}")

        # Confirm the saved row belongs to this Firebase account without printing the UID.
        profile = User.objects.filter(
            pk=response.json()["id"], firebase_uid=login["localId"]
        ).first()
        if profile is None:
            raise CommandError("Could not confirm the saved profile.")

        result = "Profile created" if response.status_code == 201 else "Profile already exists"
        self.stdout.write(f"HTTP {response.status_code} - {result}")
        self.stdout.write(f"Verified database row: ID {profile.pk}, role {profile.role}")
