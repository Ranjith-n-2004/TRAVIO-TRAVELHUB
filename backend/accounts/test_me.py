from unittest.mock import patch

from django.test import SimpleTestCase
from firebase_admin import auth
from google.auth.exceptions import TransportError

from .models import User


class ProfileTests(SimpleTestCase):
    def setUp(self):
        self.verify = self.enterContext(patch("accounts.authentication.verify_firebase_token"))
        self.verify.return_value = {
            "uid": "owner", "email": "user@example.com", "email_verified": True,
        }
        self.lookup = self.enterContext(patch.object(User.objects, "get"))

    def profile(self):
        return self.client.get("/api/auth/me/?id=999", HTTP_AUTHORIZATION="Bearer test")

    def test_only_own_profile_is_returned(self):
        self.lookup.return_value = User(pk=7, name="Maya", email="user@example.com")
        response = self.profile()
        self.assertEqual(response.status_code, 200)
        self.lookup.assert_called_once_with(firebase_uid="owner")
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.json(), {
            "id": 7, "name": "Maya", "email": "user@example.com",
            "role": "traveller", "account_status": "active",
        })

    def test_missing_or_malformed_header(self):
        for header in ("", "Basic test", "Bearer a b"):
            response = self.client.get("/api/auth/me/", HTTP_AUTHORIZATION=header)
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response["WWW-Authenticate"], "Bearer")
        self.verify.assert_not_called()

    def test_invalid_token(self):
        self.verify.side_effect = auth.InvalidIdTokenError("invalid")
        self.assertEqual(self.profile().status_code, 401)
        self.lookup.assert_not_called()

    def test_unverified_email(self):
        self.verify.return_value["email_verified"] = False
        self.assertEqual(self.profile().status_code, 403)
        self.lookup.assert_not_called()

    def test_unregistered_identity(self):
        self.lookup.side_effect = User.DoesNotExist
        self.assertEqual(self.profile().status_code, 403)

    def test_inactive_accounts(self):
        for status in (User.Status.PENDING, User.Status.SUSPENDED):
            self.lookup.return_value = User(account_status=status)
            self.assertEqual(self.profile().status_code, 403)

    def test_firebase_outage(self):
        self.verify.side_effect = TransportError("disconnected")
        self.assertEqual(self.profile().status_code, 503)
        self.lookup.assert_not_called()
