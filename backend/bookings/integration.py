from datetime import timedelta
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from operators.models import OperatorApplication
from trips.models import Trip
from .models import Booking


class BookingFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.traveller = User.objects.create(firebase_uid="buyer")
        self.client.force_authenticate(self.traveller)
        admin = User.objects.create(firebase_uid="admin", role="admin")
        self.owner, self.other = [
            User.objects.create(firebase_uid=uid, role="operator") for uid in ("one", "two")
        ]
        for user in (self.owner, self.other):
            OperatorApplication.objects.create(
                applicant=user, approval_status="approved", reviewed_by=admin, reviewed_at=timezone.now(),
            )
        self.trip = Trip.objects.create(
            operator=self.owner, title="Coorg", approval_status="approved", capacity=3,
            price_per_person="2499.50", departure_at=timezone.now() + timedelta(days=2),
            return_at=timezone.now() + timedelta(days=4),
        )
        self.public = f"/api/trips/{self.trip.pk}/"
        self.edit = f"/api/operators/trips/{self.trip.pk}/"

    def reserve(self, count=2, **values):
        return self.client.post("/api/bookings/", {
            "trip_id": self.trip.pk, "participant_count": count,
            "traveller_name": "Maya", "traveller_phone": "+91 98765-43210", **values,
        }, format="json")

    def test_operator_tracking_counts_groups_and_people_separately(self):
        first = self.reserve(2).json()["id"]
        self.reserve(1)
        roster = f"/api/operators/bookings/?trip_id={self.trip.pk}"
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(roster).json()["count"], 0)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(roster + "bad").status_code, 400)
        self.assertEqual(self.client.get(roster + "0").json()["count"], 0)

        def totals():
            row = self.client.get("/api/operators/trips/").json()["results"][0]
            return row["confirmed_groups"], row["booked_people"]

        self.assertEqual(totals(), (2, 3))
        self.client.post(f"/api/operators/bookings/{first}/cancel/")
        self.assertEqual(totals(), (1, 1))
        # Keep cancelled groups visible for the operator's booking history.
        self.assertEqual(self.client.get(roster).json()["count"], 2)

    def test_group_price_availability_and_sold_out(self):
        result = self.reserve()
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json()["total_price"], "4999.00")
        self.assertEqual(result.json()["payment_status"], "pending")
        self.assertEqual(self.client.get(self.public).json()["available_capacity"], 1)
        self.assertEqual(self.reserve().status_code, 409)
        self.assertEqual(self.reserve(1).status_code, 201)
        self.assertEqual(self.client.get(self.public).json()["available_capacity"], 0)
        self.assertEqual(self.reserve(1).status_code, 409)

    def test_cancellation_is_repeatable(self):
        pk = self.reserve().json()["id"]
        for _ in range(2):
            self.assertEqual(self.client.post(f"/api/bookings/{pk}/cancel/").status_code, 200)
            self.assertEqual(self.client.get(self.public).json()["available_capacity"], 3)
        self.assertEqual(self.reserve(3).status_code, 201)

    def test_owner_scope_and_traveller_privacy(self):
        pk = self.reserve().json()["id"]
        self.client.force_authenticate(self.other)
        url = "/api/operators/bookings/"
        self.assertEqual(self.client.get(url).json()["count"], 0)
        self.assertEqual(self.client.post(f"{url}{pk}/cancel/").status_code, 404)
        self.assertEqual(self.reserve(1).status_code, 403)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(url).json()["count"], 1)
        self.assertEqual(self.client.post(f"/api/operators/bookings/{pk}/cancel/").status_code, 200)

    def test_business_accounts_cannot_use_personal_booking_routes(self):
        pk = self.reserve().json()["id"]
        self.assertEqual(self.client.get("/api/operators/bookings/").status_code, 403)
        applicant = User.objects.create(firebase_uid="applicant", operator_signup=True)
        for user in (applicant, self.owner, self.other):
            self.client.force_authenticate(user)
            self.assertEqual(self.reserve(1).status_code, 403)
            self.assertEqual(self.client.get("/api/bookings/").status_code, 403)
            self.assertEqual(self.client.get(f"/api/bookings/{pk}/").status_code, 403)
            self.assertEqual(self.client.post(f"/api/bookings/{pk}/cancel/").status_code, 403)
        self.assertEqual(Booking.objects.get().booking_status, "confirmed")

    def test_contact_is_private_and_independent_of_profile_edits(self):
        for invalid in ({"traveller_name": "  "}, {"traveller_phone": "abc"}):
            self.assertEqual(self.reserve(**invalid).status_code, 400)
        self.assertFalse(Booking.objects.exists())
        result = self.reserve().json()
        self.assertEqual(result["traveller_phone"], "+919876543210")
        User.objects.filter(pk=self.traveller.pk).update(name="Changed", phone="9876500000")
        self.assertNotIn("traveller_phone", self.client.get(self.public).json())
        self.client.force_authenticate(self.owner)
        row = self.client.get("/api/operators/bookings/").json()["results"][0]
        self.assertEqual((row["traveller_name"], row["traveller_phone"]), ("Maya", "+919876543210"))

    def test_invalid_payload_and_authentication(self):
        for count in (0, -1, 1.5):
            self.assertEqual(self.reserve(count).status_code, 400)
        for key in ("seat", "total_price", "traveller_id", "payment_status"):
            self.assertEqual(self.reserve(**{key: 1}).status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.reserve().status_code, 401)
        self.assertFalse(Booking.objects.exists())

    def test_unavailable_departures(self):
        for status in ("pending", "rejected"):
            Trip.objects.update(approval_status=status)
            self.assertEqual(self.reserve().status_code, 409)
        Trip.objects.update(approval_status="approved", departure_at=timezone.now())
        self.assertEqual(self.reserve().status_code, 409)

    def test_edit_and_cancellation(self):
        self.reserve()
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.patch(self.edit, {"capacity": 1}).status_code, 400)
        self.assertEqual(self.client.patch(self.edit, {"price_per_person": "9.00"}).status_code, 200)
        self.assertEqual(str(Booking.objects.get().total_price), "4999.00")
        self.assertEqual(self.client.delete(self.edit).status_code, 204)
        self.assertEqual(Booking.objects.get().booking_status, "cancelled")

    def test_command(self):
        identity = {"uid": "buyer", "email": "demo@example.com", "email_verified": True}
        with patch("bookings.management.commands.booking.sign_in", return_value={"idToken": "test"}), \
             patch("accounts.authentication.verify_firebase_token", return_value=identity), \
             patch("builtins.input", side_effect=["Maya", "9876543210", "y", "y"]):
            call_command("booking", "reserve", str(self.trip.pk), "2")
            call_command("booking", "history")
            call_command("booking", "cancel", str(Booking.objects.get().pk))
        self.assertEqual(Booking.objects.get().booking_status, "cancelled")

    def test_reports_exclude_non_admins(self):
        urls = ["/api/admin/bookings/", "/api/admin/overview/"]
        for user in (None, self.traveller, self.owner):
            self.client.force_authenticate(user)
            for url in urls:
                self.assertEqual(self.client.get(url).status_code, 403 if user else 401)

    def test_admin_totals_and_search(self):
        admin = User.objects.get(role="admin")
        self.client.force_authenticate(admin)
        url = "/api/admin/bookings/"
        stats = "/api/admin/overview/"
        self.assertEqual(self.client.get(stats).json()["booking_value"], "0.00")
        self.assertEqual(self.client.post(url, {}).status_code, 405)
        self.assertEqual(self.client.get(url + "?status=bad").status_code, 400)
        self.client.force_authenticate(self.traveller)
        first = self.reserve(2).json()["id"]
        other = self.reserve(1, traveller_name="Other").json()["id"]
        self.client.post(f"/api/bookings/{other}/cancel/")
        self.client.force_authenticate(admin)
        Trip.objects.update(price_per_person="100.00")
        response = self.client.get(stats)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.json(), {
            "bookings": 2, "confirmed": 1, "cancelled": 1, "participants": 2,
            "booking_value": "4999.00", "operators": 2, "travellers": 1,
            "published": 1, "pending_trips": 0, "pending_applications": 0,
        })
        records = self.client.get(url, {"search": f"#{first}"})
        self.assertIn("no-store", records["Cache-Control"])
        self.assertEqual(records.json()["count"], 1)
        self.assertEqual(records.json()["results"][0]["traveller_name"], "Maya")
        self.assertNotIn("firebase_uid", records.json()["results"][0])
        self.assertEqual(self.client.get(url + "?search=maya&status=cancelled").json()["count"], 0)
        self.assertEqual(self.client.get(url + "?search=coorg&status=cancelled").json()["count"], 1)
        self.assertEqual(self.client.get(url + "?search=98765").json()["count"], 2)
        self.owner.account_status = "suspended"
        self.owner.save(update_fields=["account_status"])
        self.assertEqual(self.client.get(stats).json()["published"], 0)
        self.assertEqual(self.client.get(url).json()["count"], 2)

    def test_booking_contact_is_scoped_and_current(self):
        OperatorApplication.objects.filter(applicant=self.owner).update(
            agency_name="Trail Tours", contact_number="9876543210",
        )
        row = self.reserve().json()
        url = f"/api/bookings/{row['id']}/"
        self.assertEqual(row["agency_name"], "Trail Tours")
        self.assertEqual(self.client.get(url).json()["agency_phone"], "9876543210")
        self.assertNotIn("agency_phone", self.client.get(self.public).json())
        self.client.force_authenticate(User.objects.create(firebase_uid="other-buyer"))
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_authenticate(self.traveller)
        User.objects.filter(pk=self.owner.pk).update(account_status="suspended")
        self.assertIsNone(self.client.get(url).json()["agency_phone"])

    def test_support_is_private_and_replies_are_preserved(self):
        pk = self.reserve().json()["id"]
        url = f"/api/bookings/{pk}/support/"
        inbox = "/api/admin/support/"
        self.assertEqual(self.client.post(url, {"message": "  "}).status_code, 400)
        self.assertEqual(self.client.post(url, {"message": "a" * 1501}).status_code, 400)
        answer = self.client.post(url, {"message": "Meeting point?", "reply": "fake"})
        self.assertEqual(answer.status_code, 201)
        self.assertEqual(answer.json()["reply"], "")
        reply = inbox + str(answer.json()["id"]) + "/reply/"
        self.assertEqual(self.client.get(inbox).status_code, 403)
        self.assertEqual(self.client.post(reply, {"message": "fake"}).status_code, 403)
        self.client.force_authenticate(User.objects.create(firebase_uid="stranger"))
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(url, {"message": "hello"}).status_code, 404)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.assertEqual(self.client.get(inbox).status_code, 403)
        self.client.force_authenticate(User.objects.get(role="admin"))
        self.assertEqual(self.client.get(inbox).json()["count"], 1)
        self.assertEqual(self.client.post(reply, {"message": "Main gate"}).status_code, 200)
        self.assertEqual(self.client.post(reply, {"message": "Replace"}).status_code, 409)
        self.assertEqual(self.client.get(inbox).json()["count"], 0)
        self.assertEqual(self.client.get(inbox + "?status=answered").json()["count"], 1)
        self.client.force_authenticate(self.traveller)
        self.client.post(f"/api/bookings/{pk}/cancel/")
        self.assertEqual(self.client.get(url).json()["results"][0]["reply"], "Main gate")
        self.assertIn("no-store", self.client.get(url)["Cache-Control"])
        self.assertEqual(self.client.post(url, {"message": "Cancellation?"}).status_code, 201)
