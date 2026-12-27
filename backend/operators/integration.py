from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import OperatorApplication


class ApplicationStatusTests(TestCase):
    @patch("accounts.authentication.verify_firebase_token")
    def test_signup_choice_is_fixed_and_never_grants_operator_access(self, verify):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer test")
        register = "/api/auth/register/"
        apply = "/api/operators/apply/"
        details = {"agency_name": "Hill Tours", "contact_number": "9876543210",
                   "business_details": "Day hikes"}
        for kind in ("traveller", "operator"):
            verify.return_value = {"uid": kind, "email": kind + "@example.com",
                                   "email_verified": True}
            self.assertEqual(client.post(register, {"signup_type": "admin"}).status_code, 400)
            response = client.post(register, {"signup_type": kind, "role": "operator"})
            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.json()["role"], "traveller")
            client.post(register, {"signup_type": "operator"})
            self.assertEqual(client.get("/api/auth/me/").json()["operator_signup"],
                             kind == "operator")
            self.assertEqual(client.post(apply, details).status_code,
                             201 if kind == "operator" else 403)
            self.assertEqual(client.get("/api/operators/trips/").status_code, 403)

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
