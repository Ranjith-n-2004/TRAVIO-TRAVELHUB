from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase


User = get_user_model()


class UserTests(SimpleTestCase):
    def test_registration_cannot_grant_privileges(self):
        # Skip the database write until we create the first migration.
        with patch.object(User, "save") as save:
            user = User.objects.create_user(
                "ExampleUID", "traveller@example.com", role="admin",
                is_staff=True, is_superuser=True,
            )
        save.assert_called_once()
        self.assertEqual(user.role, User.Role.TRAVELLER)
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertFalse(user.has_usable_password())

    def test_pending_and_suspended_accounts_are_inactive(self):
        for status in (User.Status.PENDING, User.Status.SUSPENDED):
            with self.subTest(status=status):
                self.assertFalse(User(account_status=status).is_active)

    def test_missing_identity_is_rejected(self):
        with self.assertRaises(ValueError):
            User.objects.create_user("", "traveller@example.com")
