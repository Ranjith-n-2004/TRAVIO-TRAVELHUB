from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in


class Command(BaseCommand):
    help = "Reserve places, view bookings or cancel a reservation."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["reserve", "history", "cancel", "operator"])
        parser.add_argument("record_id", type=int, nargs="?")
        parser.add_argument("count", type=int, nargs="?")
        parser.add_argument("--page", type=int, default=1)

    def handle(self, *args, **options):
        action, pk, count = options["action"], options["record_id"], options["count"]
        if action in ("reserve", "cancel") and (not pk or pk < 1):
            raise CommandError("Enter the trip ID for reserve or booking ID for cancel.")
        if action == "reserve" and (not count or count < 1):
            raise CommandError("Enter a positive participant count.")

        token = sign_in()["idToken"]
        client = Client(HTTP_HOST="localhost", HTTP_AUTHORIZATION="Bearer " + token)

        def checked(response):
            if response.status_code not in (200, 201):
                raise CommandError(f"HTTP {response.status_code}: {response.json()}")
            return response.json()

        if action == "reserve":
            trip = checked(client.get(reverse("public-trip-detail", args=[pk])))
            self.stdout.write(f"{trip['title']!r} | INR {trip['price_per_person']} per person")
            self.stdout.write(f"Places available: {trip['available_capacity']}")
            name = input("Group contact name: ").strip()
            phone = input("Group contact phone: ").strip()
            if input(f"Reserve {count} places on trip #{pk}? [y/N] ").strip().lower() != "y":
                return
            # The backend locks the trip and checks the current price and capacity again.
            rows = [checked(client.post(reverse("booking-list"), {
                "trip_id": pk, "participant_count": count,
                "traveller_name": name, "traveller_phone": phone,
            }, content_type="application/json"))]
        elif action == "cancel":
            if input(f"Cancel booking #{pk}? [y/N] ").strip().lower() != "y":
                return
            rows = [checked(client.post(reverse("booking-cancel", args=[pk])))]
        else:
            route = "booking-list" if action == "history" else "operator-booking-list"
            page = checked(client.get(reverse(route), {"page": options["page"]}))
            self.stdout.write(f"Total bookings: {page['count']}")
            rows = page["results"]
        for row in rows:
            self.stdout.write(
                f"Booking #{row['id']} | {row['title']!r} | {row['participant_count']} people | "
                f"INR {row['total_price']} | {row['booking_status']} | payment {row['payment_status']}"
            )
