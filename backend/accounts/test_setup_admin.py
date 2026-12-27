from unittest.mock import patch

from django.core.management.base import CommandError
from django.test import SimpleTestCase

from .management.commands import setup_admin


class AdminSetupTests(SimpleTestCase):
    def setUp(self):
        self.enterContext(patch.dict("os.environ", FIREBASE_AUTH_EMULATOR_HOST=""))
        self.enterContext(patch.object(setup_admin, "sign_in", return_value={"idToken": "test"}))
        self.verify = self.enterContext(patch.object(setup_admin, "verify_firebase_token"))
        self.verify.return_value = {"email": "admin@example.com", "uid": "verified", "email_verified": True}
        self.create = self.enterContext(patch.object(setup_admin, "create_first_admin"))
        self.command = setup_admin.Command()
        self.enterContext(patch.object(self.command.stdout, "write"))

    def test_unverified_email_cannot_be_admin(self):
        self.verify.return_value["email_verified"] = False
        with self.assertRaises(CommandError):
            self.command.handle()
        self.create.assert_not_called()

    @patch("builtins.input", return_value="")
    def test_cancel_by_default(self, prompt):
        self.command.handle()
        self.create.assert_not_called()

    @patch("builtins.input", return_value="CREATE ADMIN")
    def test_confirm_verified_identity(self, prompt):
        self.command.handle()
        self.create.assert_called_once_with("verified", "admin@example.com")
