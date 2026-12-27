from unittest.mock import patch

from django.test import SimpleTestCase

from accounts.models import User
from .models import OperatorApplication


class ApplyTests(SimpleTestCase):
    url = "/api/operators/apply/"

    def setUp(self):
        verify = self.enterContext(patch("accounts.authentication.verify_firebase_token"))
        verify.return_value = {"uid": "owner", "email": "test@example.com", "email_verified": True}
        self.user = User(pk=7, operator_signup=True)
        self.enterContext(patch.object(User.objects, "get", return_value=self.user))
        self.active = self.enterContext(patch.object(OperatorApplication.objects, "filter"))
        self.submit = self.active.return_value.get_or_create
        self.submit.return_value = (OperatorApplication(pk=8), True)
        self.data = {
            "agency_name": "Coorg Tours", "contact_number": "+91 98765-43210",
            "business_details": "Guided weekend walks",
        }

    def post(self, **changes):
        return self.client.post(self.url, self.data | changes, content_type="application/json",
                                HTTP_AUTHORIZATION="Bearer test")

    def test_applicant_is_authenticated_traveller(self):
        response = self.post()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), {"id": 8, "approval_status": "pending"})
        self.active.assert_called_once_with(active_slot=True)
        self.submit.assert_called_once_with(
            applicant=self.user, defaults=self.data | {"contact_number": "+919876543210"},
        )
        self.assertEqual(self.user.role, User.Role.TRAVELLER)

    def test_traveller_signup_cannot_apply(self):
        self.user.operator_signup = False
        self.assertEqual(self.post().status_code, 403)
        self.active.assert_not_called()

    def test_duplicate_returns_conflict(self):
        self.submit.return_value = (OperatorApplication(pk=8), False)
        self.assertEqual(self.post().status_code, 409)

    def test_identity_and_review_fields_are_rejected(self):
        for key in ("applicant_id", "reviewed_by", "approval_status", "role"):
            self.assertEqual(self.post(**{key: "approved"}).status_code, 400)
        self.active.assert_not_called()

    def test_invalid_agency_details(self):
        for key in self.data:
            self.assertEqual(self.post(**{key: "  "}).status_code, 400)
        self.assertEqual(self.post(contact_number="abc").status_code, 400)
        self.active.assert_not_called()

    def test_only_active_travellers_can_apply(self):
        self.assertEqual(self.client.post(self.url).status_code, 401)
        for role in (User.Role.OPERATOR, User.Role.ADMIN):
            self.user.role = role
            self.assertEqual(self.post().status_code, 403)
        self.user.role = User.Role.TRAVELLER
        self.user.account_status = User.Status.SUSPENDED
        self.assertEqual(self.post().status_code, 403)
        self.active.assert_not_called()
