from unittest.mock import patch

from django.test import SimpleTestCase

from accounts.models import User
from .models import OperatorApplication


class AdminListTests(SimpleTestCase):
    url = "/api/admin/operators/applications/"

    def setUp(self):
        verify = self.enterContext(patch("accounts.authentication.verify_firebase_token"))
        verify.return_value = {"uid": "admin", "email": "admin@example.com", "email_verified": True}
        self.user = User(pk=1, role=User.Role.ADMIN)
        self.enterContext(patch.object(User.objects, "get", return_value=self.user))
        self.query = self.enterContext(patch.object(OperatorApplication.objects, "select_related"))
        self.order = self.query.return_value.order_by
        self.order.return_value = []

    def get_page(self, page=1):
        return self.client.get(self.url, {"page": page}, HTTP_AUTHORIZATION="Bearer test")

    def test_missing_token(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.query.assert_not_called()

    def test_staff_flag_does_not_grant_marketplace_access(self):
        self.user.is_staff = True
        for role in (User.Role.TRAVELLER, User.Role.OPERATOR):
            self.user.role = role
            self.assertEqual(self.get_page().status_code, 403)
        self.query.assert_not_called()

    def test_inactive_admin_denied_before_query(self):
        for status in (User.Status.PENDING, User.Status.SUSPENDED):
            self.user.account_status = status
            self.assertEqual(self.get_page().status_code, 403)
        self.query.assert_not_called()

    def test_empty_list(self):
        self.assertEqual(self.get_page().json()["results"], [])

    def test_admin_sees_paginated_review_fields(self):
        applicant = User(pk=2, name="Maya", firebase_uid="private-uid")
        self.order.return_value = [
            OperatorApplication(pk=i, applicant=applicant, agency_name="Coorg Tours")
            for i in range(21, 0, -1)
        ]
        response = self.get_page()
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.order.assert_called_once_with("-created_at", "-id")
        data = response.json()
        self.assertEqual(data["count"], 21)
        self.assertEqual(len(data["results"]), 20)
        self.assertEqual(data["results"][0]["applicant_name"], "Maya")
        self.assertNotIn(b"private-uid", response.content)
        self.assertEqual(self.get_page(2).json()["results"][0]["id"], 1)

    def test_post_cannot_change_applications(self):
        response = self.client.post(self.url, HTTP_AUTHORIZATION="Bearer test")
        self.assertEqual(response.status_code, 405)
        self.query.assert_not_called()
