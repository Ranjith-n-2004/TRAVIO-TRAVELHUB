from django.core.exceptions import ValidationError
from django.test import SimpleTestCase

from accounts.models import User
from .models import OperatorApplication


class OperatorApplicationTests(SimpleTestCase):
    def test_new_application_leaves_traveller_role_unchanged(self):
        traveller = User(pk=7)
        application = OperatorApplication(applicant=traveller)
        self.assertEqual(application.approval_status, "pending")
        self.assertIsNone(application.reviewed_by_id)
        self.assertIsNone(application.reviewed_at)
        self.assertEqual(traveller.role, User.Role.TRAVELLER)

    def test_review_fields_are_not_on_the_application_form(self):
        for field in ("approval_status", "reviewed_by", "reviewed_at", "rejection_reason"):
            self.assertFalse(OperatorApplication._meta.get_field(field).editable)

    def test_rejection_needs_a_reason(self):
        for reason in ("", "   "):
            application = OperatorApplication(approval_status="rejected", rejection_reason=reason)
            with self.assertRaises(ValidationError) as error:
                application.clean()
            self.assertIn("rejection_reason", error.exception.message_dict)
