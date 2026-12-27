from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in


class Command(BaseCommand):
    help = "Sign in as a TRAVIO admin and list operator applications."

    def add_arguments(self, parser):
        parser.add_argument("--page", type=int, default=1)

    def handle(self, *args, **options):
        # Use the protected endpoint so this command follows the same access rules.
        token = sign_in()["idToken"]
        response = Client(HTTP_HOST="localhost").get(
            reverse("admin-applications"), {"page": options["page"]},
            HTTP_AUTHORIZATION="Bearer " + token,
        )
        if response.status_code != 200:
            detail = getattr(response, "data", {}).get("detail", "Could not load applications.")
            raise CommandError(f"HTTP {response.status_code}: {detail}")

        # Keep contact details and tokens out of the terminal summary.
        data = response.json()
        self.stdout.write(f"HTTP 200 - Total applications: {data['count']}")
        for row in data["results"]:
            self.stdout.write(f"#{row['id']} | {row['agency_name']!r} | {row['approval_status']}")
        if data["next"]:
            self.stdout.write(f"More results available with --page {options['page'] + 1}")
