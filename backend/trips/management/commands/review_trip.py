from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in


class Command(BaseCommand):
    help = "List pending trips or review one as a TRAVIO administrator."

    def add_arguments(self, parser):
        parser.add_argument("trip_id", type=int, nargs="?")
        parser.add_argument("decision", choices=["approve", "reject"], nargs="?")
        parser.add_argument("--page", type=int, default=1)

    def handle(self, *args, **options):
        pk, decision = options["trip_id"], options["decision"]
        if (pk is None) != (decision is None) or (pk is not None and pk < 1):
            raise CommandError("Supply both a positive trip ID and approve or reject.")
        token = sign_in()["idToken"]
        client = Client(HTTP_HOST="localhost", HTTP_AUTHORIZATION="Bearer " + token)

        def checked(response):
            if response.status_code != 200:
                raise CommandError(f"HTTP {response.status_code}: {response.json()}")
            return response.json()

        if pk is None:
            page = checked(client.get(reverse("admin-trip-list"), {
                "status": "pending", "page": options["page"],
            }))
            self.stdout.write(f"Pending trips: {page['count']}")
            for trip in page["results"]:
                self.stdout.write(f"#{trip['id']} | {trip['title']!r} | {trip['departure_at']}")
            return

        # Show operator-supplied details before asking for a decision.
        trip = checked(client.get(reverse("admin-trip-detail", args=[pk])))
        for key, value in trip.items():
            self.stdout.write(f"{key}: {value!r}")
        if trip["approval_status"] != "pending":
            raise CommandError("This trip has already been reviewed.")
        data = {}
        if decision == "reject":
            data["rejection_reason"] = input("Reason for the operator: ").strip()
        if input(f"{decision.title()} trip #{pk}? [y/N] ").strip().lower() != "y":
            self.stdout.write("Cancelled. No changes made.")
            return
        result = checked(client.post(
            reverse(f"admin-trip-{decision}", args=[pk]), data, content_type="application/json",
        ))
        self.stdout.write(f"HTTP 200 - Trip #{pk}: {result['approval_status']}")
