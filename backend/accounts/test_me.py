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
            "id": 7, "name": "Maya", "phone": "", "email": "user@example.com",
            "role": "traveller", "account_status": "active", "operator_signup": False,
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
        response = self.profile()
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "profile_missing")

    def test_inactive_accounts(self):
        for status in (User.Status.PENDING, User.Status.SUSPENDED):
            self.lookup.return_value = User(account_status=status)
            self.assertEqual(self.profile().status_code, 403)

    def test_firebase_outage(self):
        self.verify.side_effect = TransportError("disconnected")
        self.assertEqual(self.profile().status_code, 503)
        self.lookup.assert_not_called()

    def edit(self, data):
        return self.client.patch(
            "/api/auth/me/?id=999", data, content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test",
        )

    def test_update_only_authenticated_profile(self):
        user = self.lookup.return_value = User(pk=7)
        with patch.object(user, "save") as save:
            response = self.edit({"name": " Maya Rao ", "phone": "+91 98765-43210"})
        self.assertEqual(response.status_code, 200)
        self.lookup.assert_called_once_with(firebase_uid="owner")
        self.assertEqual(response.json()["id"], 7)
        self.assertEqual(response.json()["name"], "Maya Rao")
        self.assertEqual(response.json()["phone"], "+919876543210")
        save.assert_called_once_with(update_fields=["name", "phone"])

    def test_clear_phone_without_changing_name(self):
        user = self.lookup.return_value = User(pk=7, name="Maya", phone="1234567890")
        with patch.object(user, "save") as save:
            response = self.edit({"phone": ""})
        self.assertEqual(response.json()["name"], "Maya")
        self.assertEqual(response.json()["phone"], "")
        save.assert_called_once_with(update_fields=["phone"])

    def test_reject_protected_fields_and_invalid_edits_without_saving(self):
        user = self.lookup.return_value = User(pk=7, name="Maya")
        with patch.object(user, "save") as save:
            for key in ("role", "operator_signup", "id", "account_status", "email", "firebase_uid", "is_staff"):
                with self.subTest(key=key):
                    self.assertEqual(self.edit({"name": "Changed", key: "x"}).status_code, 400)
            for data in ({}, {"name": " "}, {"phone": "123abc"}, {"name": "a" * 151}):
                self.assertEqual(self.edit(data).status_code, 400)
        save.assert_not_called()
        self.assertEqual(user.name, "Maya")

    def test_edit_requires_active_login(self):
        self.assertEqual(self.client.patch("/api/auth/me/").status_code, 401)
        self.lookup.return_value = User(account_status=User.Status.SUSPENDED)
        self.assertEqual(self.edit({"name": "Changed"}).status_code, 403)
