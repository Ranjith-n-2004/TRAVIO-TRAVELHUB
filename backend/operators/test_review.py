from unittest.mock import patch

from django.test import SimpleTestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import OperatorApplication


class ReviewTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User(pk=3, role=User.Role.ADMIN)
        self.client.force_authenticate(user=self.admin)
        self.traveller = User(pk=7)
        self.application = OperatorApplication(pk=1, applicant=self.traveller)
        # Exercise the API without editing real applications or user profiles.
        self.enterContext(patch("operators.views.transaction.atomic"))
        self.lock = self.enterContext(patch.object(OperatorApplication.objects, "select_for_update"))
        self.enterContext(patch("operators.views.get_object_or_404", return_value=self.application))
        users = self.enterContext(patch.object(User.objects, "select_for_update"))
        users.return_value.get.return_value = self.traveller
        self.save_role = self.enterContext(patch.object(self.traveller, "save"))
        self.save_review = self.enterContext(patch.object(self.application, "save"))

    def post(self, action="approve", **body):
        return self.client.post(f"/api/admin/operators/applications/1/{action}/", body, format="json")

    def test_approval_records_authenticated_reviewer(self):
        response = self.post(reviewed_by_id=99)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.application.approval_status, "approved")
        self.assertEqual(self.application.reviewed_by, self.admin)
        self.assertIsNotNone(self.application.reviewed_at)
        self.assertEqual(self.traveller.role, "operator")
        self.save_role.assert_called_once_with(update_fields=["role"])
        self.save_review.assert_called_once()

    def test_rejection_preserves_traveller(self):
        response = self.post("reject", rejection_reason="  Missing details  ")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.application.rejection_reason, "Missing details")
        self.assertEqual(self.application.approval_status, "rejected")
        self.save_role.assert_not_called()

    def test_missing_reason(self):
        for reason in ("", "  ", None, 4):
            self.assertEqual(self.post("reject", rejection_reason=reason).status_code, 400)
        self.lock.assert_not_called()

    def test_duplicate_decision(self):
        for status in ("approved", "rejected"):
            self.application.approval_status = status
            self.assertEqual(self.post().status_code, 409)
            self.assertEqual(self.post("reject", rejection_reason="late").status_code, 409)
        self.save_review.assert_not_called()
        self.save_role.assert_not_called()

    def test_non_admin(self):
        for role in ("traveller", "operator"):
            self.admin.role = role
            self.assertEqual(self.post().status_code, 403)
            self.assertEqual(self.post("reject", rejection_reason="test").status_code, 403)
        self.lock.assert_not_called()

    def test_self_review(self):
        self.application.applicant = self.admin
        self.assertEqual(self.post().status_code, 403)
        self.save_review.assert_not_called()

    def test_suspended_traveller(self):
        self.traveller.account_status = "suspended"
        self.assertEqual(self.post().status_code, 409)
        self.save_role.assert_not_called()
