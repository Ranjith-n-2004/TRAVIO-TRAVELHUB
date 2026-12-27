from datetime import datetime
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in


class Command(BaseCommand):
    help = "Submit a trip for review using your approved operator account."

    def handle(self, *args, **options):
        token = sign_in()["idToken"]
        data = {}
        for field in ("title", "destination", "category", "description", "itinerary"):
            data[field] = input(field.title() + ": ").strip()

        # Local operators enter India time. The API receives an explicit UTC offset.
        for field in ("departure_at", "return_at"):
            raw = input(field.replace("_", " ").title() + " (IST, YYYY-MM-DD HH:MM): ")
            try:
                local = datetime.strptime(raw.strip(), "%Y-%m-%d %H:%M")
            except ValueError:
                raise CommandError("Use YYYY-MM-DD HH:MM for both dates.") from None
            data[field] = local.replace(tzinfo=ZoneInfo("Asia/Kolkata")).isoformat()

        data["price_per_person"] = input("Price per person in INR: ").strip()
        data["capacity"] = input("Maximum participants: ").strip()
        if input("Submit trip for admin review? [y/N] ").strip().lower() != "y":
            self.stdout.write("Cancelled. No changes made.")
            return
        response = Client(HTTP_HOST="localhost").post(
            reverse("operator-trip-list"), data, content_type="application/json",
            HTTP_AUTHORIZATION="Bearer " + token,
        )
        if response.status_code != 201:
            raise CommandError(f"HTTP {response.status_code}: {response.json()}")
        trip = response.json()
        self.stdout.write(f"HTTP 201 - Trip #{trip['id']}: {trip['approval_status']}")
