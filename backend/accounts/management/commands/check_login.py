from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from ..firebase_client import sign_in


class Command(BaseCommand):
    help = "Sign in with Firebase and read the current TRAVIO profile."

    def handle(self, *args, **options):
        # Use the same protected endpoint as the future React client.
        token = sign_in()["idToken"]
        response = Client(HTTP_HOST="localhost").get(
            reverse("me"), HTTP_AUTHORIZATION="Bearer " + token
        )
        if response.status_code != 200:
            detail = getattr(response, "data", {}).get("detail", "Login check failed.")
            raise CommandError(f"HTTP {response.status_code}: {detail}")

        # Keep tokens and contact information out of terminal output.
        profile = response.json()
        self.stdout.write(f"HTTP 200 - Profile ID {profile['id']}, role {profile['role']}")
