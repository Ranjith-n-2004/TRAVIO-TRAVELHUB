from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in


class Command(BaseCommand):
    help = "Approve or reject one pending operator application as a TRAVIO admin."

    def add_arguments(self, parser):
        parser.add_argument("application_id", type=int)
        parser.add_argument("decision", choices=["approve", "reject"])

    def handle(self, *args, **options):
        pk, decision = options["application_id"], options["decision"]
        if pk < 1:
            raise CommandError("Use a positive application ID.")
        token = sign_in()["idToken"]
        data = {}
        if decision == "reject":
            data["rejection_reason"] = input("Reason for the applicant: ").strip()

        # The decision is final for this application. Cancel on any answer except y.
        if input(f"{decision.title()} application #{pk}? [y/N] ").strip().lower() != "y":
            self.stdout.write("Cancelled. No changes made.")
            return
        response = Client(HTTP_HOST="localhost").post(
            reverse(f"operator-{decision}", args=[pk]), data,
            content_type="application/json", HTTP_AUTHORIZATION="Bearer " + token,
        )
        if response.status_code != 200:
            detail = getattr(response, "data", {}).get("detail", "Review failed.")
            raise CommandError(f"HTTP {response.status_code}: {detail}")
        self.stdout.write(f"HTTP 200 - Application #{pk}: {response.json()['approval_status']}")
