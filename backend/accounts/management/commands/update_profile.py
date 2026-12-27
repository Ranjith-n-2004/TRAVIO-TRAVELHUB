from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from ..firebase_client import sign_in


class Command(BaseCommand):
    help = "Edit your own TRAVIO profile using Firebase sign-in."

    def handle(self, *args, **options):
        login = sign_in()
        # Omit blank entries so PATCH preserves the current value.
        changes = {}
        for field in ("name", "phone"):
            value = input(f"New {field} (Enter to keep current): ").strip()
            if value:
                changes[field] = value
        if not changes or input("Save these changes to MySQL? [y/N] ").lower() != "y":
            self.stdout.write("No changes made.")
            return

        response = Client(HTTP_HOST="localhost").patch(
            reverse("me"), changes, content_type="application/json",
            HTTP_AUTHORIZATION="Bearer " + login["idToken"],
        )
        if response.status_code != 200:
            raise CommandError(f"HTTP {response.status_code}: {response.json()}")
        self.stdout.write("HTTP 200 - Profile updated.")
