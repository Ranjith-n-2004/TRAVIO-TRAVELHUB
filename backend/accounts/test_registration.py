from unittest.mock import patch

from django.test import SimpleTestCase
from firebase_admin import auth
from google.auth.exceptions import TransportError

from .models import User


class RegistrationTests(SimpleTestCase):
    url = "/api/auth/register/"

    def setUp(self):
        # Simulate Firebase and MySQL so no real account or token is needed.
        self.verify = self.enterContext(patch("accounts.authentication.verify_firebase_token"))
        self.lookup = self.enterContext(patch.object(User.objects, "get_or_create"))
        self.verify.return_value = {
            "uid": "verified-id", "email": "demo@example.com", "email_verified": True,
        }

    def register(self):
        return self.client.post(
            self.url, {"role": "admin", "firebase_uid": "fake"},
            HTTP_AUTHORIZATION="Bearer test-token",
        )

    def test_missing_or_invalid_token(self):
        self.assertEqual(self.client.post(self.url).status_code, 401)
        self.verify.assert_not_called()
        self.verify.side_effect = auth.InvalidIdTokenError("invalid")
        self.assertEqual(self.register().status_code, 401)
        self.lookup.assert_not_called()

    def test_unverified_email(self):
        self.verify.return_value["email_verified"] = False
        self.assertEqual(self.register().status_code, 403)
        self.lookup.assert_not_called()

    def test_creation_and_retry_ignore_forged_fields(self):
        user = User(pk=1)
        self.lookup.side_effect = [(user, True), (user, False)]
        for status in (201, 200):
            response = self.register()
            self.assertEqual(response.status_code, status)
            self.assertEqual(response.json(), {"id": 1, "role": "traveller"})
            fields = self.lookup.call_args.kwargs
            self.assertEqual(fields["firebase_uid"], "verified-id")
            profile = User(**fields["defaults"])
            self.assertEqual(profile.email, "demo@example.com")
            self.assertFalse(profile.has_usable_password())
            self.assertEqual(profile.role, User.Role.TRAVELLER)

    def test_suspended_user_cannot_register_again(self):
        self.lookup.return_value = (User(account_status=User.Status.SUSPENDED), False)
        self.assertEqual(self.register().status_code, 403)

    def test_google_connection_failure_leaves_profiles_untouched(self):
        self.verify.side_effect = TransportError("disconnected")
        self.assertEqual(self.register().status_code, 503)
        self.lookup.assert_not_called()
