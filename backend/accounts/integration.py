"""Run with config.test_settings to keep real accounts unchanged."""
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from bookings.models import Booking
from operators.models import OperatorApplication
from trips.models import Trip
from .models import AccountStatusChange, User


class AccountManagementTests(TestCase):
    base = "/api/admin/accounts/"

    def setUp(self):
        self.admin = User.objects.create(firebase_uid="admin", role="admin")
        self.buyer = User.objects.create(firebase_uid="buyer", email="maya@example.com")
        self.operator = User.objects.create(firebase_uid="operator", role="operator")
        self.applicant = User.objects.create(firebase_uid="new", operator_signup=True)
        OperatorApplication.objects.create(
            applicant=self.operator, agency_name="Valley Tours", approval_status="approved",
            reviewed_by=self.admin, reviewed_at=timezone.now(),
        )
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def change(self, user, action="suspend", reason="Review", **extra):
        return self.client.post(f"{self.base}{user.pk}/status/",
                                {"action": action, "reason": reason, **extra}, format="json")

    def test_privileged_accounts_and_applicants_are_excluded(self):
        for user in [self.admin, self.applicant, User.objects.create(firebase_uid="staff", is_staff=True)]:
            self.assertEqual(self.change(user).status_code, 404)
        for user in [self.operator, self.buyer, None]:
            self.client.force_authenticate(user)
            expected = 403 if user else 401
            self.assertEqual(self.client.get(self.base).status_code, expected)
            self.assertEqual(self.change(self.buyer).status_code, expected)
        self.assertFalse(AccountStatusChange.objects.exists())

    def test_directory_is_filtered_before_pagination(self):
        User.objects.bulk_create([User(firebase_uid=f"user{i}") for i in range(20)])
        url = self.base + "?role=traveller"
        result = self.client.get(url)
        self.assertIn("no-store", result["Cache-Control"])
        self.assertEqual(result.json()["count"], 21)
        self.assertEqual(len(self.client.get(url + "&page=2").json()["results"]), 1)
        row = self.client.get(url + "&search=maya").json()["results"][0]
        self.assertEqual(row["id"], self.buyer.pk)
        self.assertNotIn("firebase_uid", row)
        self.assertNotIn("password", row)
        self.assertEqual(self.client.get(self.base + "?role=operator&search=valley").json()["count"], 1)
        self.assertEqual(self.client.get(self.base + "?role=admin").status_code, 400)

    def test_invalid_changes_and_repeat_requests(self):
        self.assertEqual(self.change(self.buyer, reason="  ").status_code, 400)
        self.assertEqual(self.change(self.buyer, role="admin").status_code, 400)
        self.assertEqual(self.change(self.buyer, action="delete").status_code, 400)
        self.assertEqual(self.change(self.buyer).status_code, 200)
        self.assertEqual(self.change(self.buyer).status_code, 409)
        change = AccountStatusChange.objects.get()
        self.assertEqual((change.actor, change.account, change.reason), (self.admin, self.buyer, "Review"))

    @patch("accounts.authentication.verify_firebase_token")
    def test_existing_sessions_and_trip_visibility(self, verify):
        start = timezone.now() + timedelta(days=5)
        trip = Trip.objects.create(operator=self.operator, approval_status="approved",
                                   capacity=3, price_per_person="300", departure_at=start,
                                   return_at=start + timedelta(days=1))
        booking = Booking.objects.create(trip=trip, traveller=self.buyer, participant_count=2,
                                         unit_price=300, total_price=600)
        session = APIClient()
        session.credentials(HTTP_AUTHORIZATION="Bearer existing")
        for user in (self.buyer, self.operator):
            verify.return_value = {"uid": user.firebase_uid, "email": "test@example.com",
                                   "email_verified": True}
            self.assertEqual(session.get("/api/auth/me/").status_code, 200)
            self.assertEqual(self.change(user).status_code, 200)
            self.assertEqual(session.get("/api/auth/me/").status_code, 403)
            visible = self.client.get("/api/trips/").json()["count"]
            self.assertEqual(visible, 0 if user == self.operator else 1)
            self.assertEqual(self.change(user, "reactivate", "").status_code, 200)
            self.assertEqual(session.get("/api/auth/me/").status_code, 200)
            self.assertEqual(self.client.get("/api/trips/").json()["results"][0]["available_capacity"], 1)
        booking.refresh_from_db()
        self.assertEqual(booking.booking_status, "confirmed")
