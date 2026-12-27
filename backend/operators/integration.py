from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import OperatorApplication


class ApplicationStatusTests(TestCase):
    def test_only_latest_personal_application_is_visible(self):
        client = APIClient()
        url = "/api/operators/application/"
        self.assertIn(client.get(url).status_code, (401, 403))
        traveller = User.objects.create(firebase_uid="applicant")
        other = User.objects.create(firebase_uid="other")
        admin = User.objects.create(firebase_uid="reviewer", role="admin")
        client.force_authenticate(traveller)
        self.assertIsNone(client.get(url).json()["application"])
        OperatorApplication.objects.create(
            applicant=traveller, approval_status="rejected", reviewed_by=admin,
            reviewed_at=timezone.now(), rejection_reason="Check contact number",
        )
        self.assertEqual(client.get(url).json()["application"]["rejection_reason"],
                         "Check contact number")
        latest = OperatorApplication.objects.create(applicant=traveller)
        OperatorApplication.objects.create(applicant=other)
        response = client.get(url, {"applicant": other.pk})
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.json()["role"], "traveller")
        self.assertEqual(response.json()["application"]["id"], latest.pk)
        self.assertNotIn("reviewed_by_id", response.json()["application"])
