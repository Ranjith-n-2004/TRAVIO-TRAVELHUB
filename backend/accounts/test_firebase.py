from unittest.mock import patch

from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, override_settings
from firebase_admin import auth
from google.auth.exceptions import TransportError

from . import firebase


@override_settings(FIREBASE_PROJECT_ID="travio-test")
class FirebaseTests(SimpleTestCase):
    # Mock the SDK boundary so tests need no live account or private credentials.
    @override_settings(FIREBASE_PROJECT_ID="")
    def test_missing_project_id_stops_verification(self):
        with self.assertRaises(ImproperlyConfigured):
            firebase.verify_firebase_token("test-token")

    @patch.object(firebase, "_app", None)
    @patch("accounts.firebase.firebase_admin.initialize_app")
    @patch("accounts.firebase.auth.verify_id_token")
    def test_reuse_app_but_verify_every_token(self, verify, initialize):
        verify.return_value = {"uid": "example"}
        for token in ("first", "second"):
            self.assertEqual(firebase.verify_firebase_token(token), {"uid": "example"})
            verify.assert_called_with(token, app=initialize.return_value, check_revoked=True)
        initialize.assert_called_once_with(options={"projectId": "travio-test"}, name="travio")
        self.assertEqual(verify.call_count, 2)

    @patch("accounts.firebase.get_firebase_app")
    @patch("accounts.firebase.auth.verify_id_token")
    def test_invalid_token_cannot_return_claims(self, verify, get_app):
        verify.side_effect = auth.InvalidIdTokenError("Invalid test token")
        with self.assertRaises(auth.InvalidIdTokenError):
            firebase.verify_firebase_token("bad-token")

    @patch("accounts.firebase.sleep")
    @patch("accounts.firebase.get_firebase_app")
    @patch("accounts.firebase.auth.verify_id_token")
    def test_connection_drop_retries_once(self, verify, get_app, sleep):
        verify.side_effect = [TransportError("disconnected"), {"uid": "example"}]
        self.assertEqual(firebase.verify_firebase_token("test"), {"uid": "example"})
        self.assertEqual(verify.call_count, 2)
        sleep.assert_called_once_with(1)
        verify.assert_called_with("test", app=get_app.return_value, check_revoked=True)

    @patch("accounts.firebase.sleep")
    @patch("accounts.firebase.get_firebase_app")
    @patch("accounts.firebase.auth.verify_id_token")
    def test_persistent_disconnect_stops_after_retry(self, verify, get_app, sleep):
        verify.side_effect = TransportError("disconnected")
        with self.assertRaises(TransportError):
            firebase.verify_firebase_token("test")
        self.assertEqual(verify.call_count, 2)
