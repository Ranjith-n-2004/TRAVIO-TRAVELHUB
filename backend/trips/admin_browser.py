"""Browser integration test. Start Vite on port 5173 and use config.test_settings."""
import subprocess
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.files import File
from rest_framework.test import APIClient
from unittest.mock import patch

from django.test import LiveServerTestCase
from django.utils import timezone

from accounts.models import User
from bookings.models import Booking, SupportRequest
from operators.models import OperatorApplication
from .models import Trip


class AdminBrowserTests(LiveServerTestCase):
    host = "127.0.0.1"

    @patch("accounts.authentication.verify_firebase_token")
    def test_review_and_publish(self, verify):
        # Only the Firebase identity is simulated. Django handles every review.
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(self.settings(MEDIA_ROOT=folder))
        admin = User.objects.create(firebase_uid="reviewer", role="admin", email="admin@example.com")
        verify.return_value = {"uid": admin.firebase_uid, "email": admin.email, "email_verified": True}
        for width in (1360, 320):
            buyer = User.objects.create(firebase_uid=f"buyer{width}", name=f"Buyer {width}",
                                email=f"buyer{width}@example.com")
            owner = User.objects.create(firebase_uid=f"owner{width}", role="operator")
            OperatorApplication.objects.create(
                applicant=owner, agency_name=f"Trail Tours {width}", approval_status="approved",
                reviewed_at=timezone.now(), reviewed_by=admin,
            )
            applicant = User.objects.create(firebase_uid=f"applicant{width}", operator_signup=True)
            OperatorApplication.objects.create(
                applicant=applicant, agency_name=f"New Tours {width}", contact_number="9876543210",
                business_details="Guided hikes",
            )
            start = timezone.now() + timedelta(days=10)
            for title in ("Forest walk", "City walk"):
                trip = Trip.objects.create(
                    operator=owner, title=f"{title} {width}", destination="Coorg", category="Nature",
                    description="Coffee estates", itinerary="Breakfast and guided walk",
                    departure_at=start, return_at=start + timedelta(hours=8),
                    capacity=20, price_per_person="900.00",
                )
                if title == "Forest walk":
                    reservation = Booking.objects.create(
                        traveller=buyer, trip=trip, participant_count=2,
                        unit_price="900.00", total_price="1800.00",
                    )
                    SupportRequest.objects.create(booking=reservation, message=f"Pickup {width}?")
                    client = APIClient()
                    client.force_authenticate(owner)
                    photo = Path(__file__).resolve().parents[2] / "frontend/public/hills.jpg"
                    with photo.open("rb") as stream, photo.open("rb") as second:
                        result = client.patch(f"/api/operators/trips/{trip.pk}/",
                                              {"cover": File(stream), "photos": [File(second)]},
                                              format="multipart")
                    self.assertEqual(result.status_code, 200)
            subprocess.run(
                ["node", "admin-smoke.mjs", self.live_server_url, str(width)],
                cwd=Path(__file__).resolve().parents[2] / "frontend", check=True, timeout=65,
            )
            applicant.refresh_from_db()
            self.assertEqual(applicant.role, "operator")
            approved = Trip.objects.get(operator=owner, approval_status="approved")
            self.assertEqual(approved.reviewed_by, admin)
            rejected = Trip.objects.get(operator=owner, approval_status="rejected")
            self.assertEqual(rejected.rejection_reason, "Please add the meeting point.")
            public = self.client.get("/api/trips/").json()["results"]
            self.assertIn(approved.pk, [row["id"] for row in public])
            self.assertNotIn(rejected.pk, [row["id"] for row in public])
