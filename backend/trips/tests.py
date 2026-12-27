from datetime import timedelta
from unittest.mock import patch

from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import Trip
from .serializers import TripSerializer


def sample_trip():
    start = timezone.now() + timedelta(days=10)
    return {
        "title": "Coorg forests", "destination": "Coorg", "category": "Nature",
        "description": "Guided walks", "itinerary": "Meet in Bengaluru",
        "departure_at": start.isoformat(), "return_at": (start + timedelta(days=2)).isoformat(),
        "price_per_person": "2500.00", "capacity": 12,
    }


class TripTests(SimpleTestCase):
    def test_valid_trip(self):
        self.assertTrue(TripSerializer(data=sample_trip()).is_valid())

    def test_invalid_fields(self):
        for field, value in (
            ("capacity", 0), ("price_per_person", "-1"), ("operator_id", 42),
            ("approval_status", "approved"), ("seat_number", 1), ("title", " "),
            ("departure_at", timezone.now().isoformat()), ("return_at", timezone.now().isoformat()),
        ):
            with self.subTest(field=field):
                self.assertFalse(TripSerializer(data=sample_trip() | {field: value}).is_valid())

    def test_partial_date_change_checks_existing_return(self):
        trip = Trip(return_at=timezone.now() + timedelta(days=1))
        data = {"departure_at": sample_trip()["departure_at"]}
        self.assertFalse(TripSerializer(trip, data=data, partial=True).is_valid())

    def test_authentication_and_approval_required(self):
        client = APIClient()
        url = "/api/operators/trips/"
        self.assertEqual(client.get(url).status_code, 401)
        for role in ("traveller", "admin"):
            client.force_authenticate(User(pk=1, role=role))
            self.assertEqual(client.get(url).status_code, 403)
        client.force_authenticate(User(pk=1, role="operator"))
        with patch.object(User, "operator_applications") as applications:
            applications.filter.return_value.exists.return_value = False
            self.assertEqual(client.get(url).status_code, 403)
