"""Run with Vite and config.test_settings. No personal account is used."""
import subprocess
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.test import LiveServerTestCase
from django.utils import timezone

from accounts.models import User
from operators.models import OperatorApplication
from trips.models import Trip
from .models import Booking


class BookingBrowserTests(LiveServerTestCase):
    host = "127.0.0.1"

    @patch("accounts.authentication.verify_firebase_token")
    def test_group_booking(self, verify):
        owner = User.objects.create(firebase_uid="owner", role="operator")
        admin = User.objects.create(firebase_uid="reviewer", role="admin")
        OperatorApplication.objects.create(
            applicant=owner, agency_name="Test Tours", approval_status="approved",
            reviewed_by=admin, reviewed_at=timezone.now(), contact_number="9876543210",
        )
        start = timezone.now() + timedelta(days=10)
        trip = Trip.objects.create(
            operator=owner, title="Morning hike", destination="Coorg", category="Nature",
            departure_at=start, return_at=start + timedelta(hours=6), capacity=5,
            price_per_person="900.00", approval_status="approved",
            reviewed_by=admin, reviewed_at=timezone.now(), itinerary="Meet at the trail",
            description="Morning trip",
        )
        for width in (1360, 320):
            buyer = User.objects.create(
                firebase_uid=f"buyer{width}", email="buyer@example.com",
                name="Test Traveller", phone="9876543210",
            )
            verify.return_value = {
                "uid": buyer.firebase_uid, "email": buyer.email, "email_verified": True,
            }
            subprocess.run(
                ["node", "booking-smoke.mjs", self.live_server_url, str(width)],
                cwd=Path(__file__).resolve().parents[2] / "frontend", check=True, timeout=60,
            )
            booking = Booking.objects.get(traveller=buyer, trip=trip)
            self.assertEqual(booking.participant_count, 2)
            self.assertEqual(booking.total_price, 1800)
            self.assertEqual(booking.booking_status, "cancelled")
            self.assertIsNotNone(booking.cancelled_at)
