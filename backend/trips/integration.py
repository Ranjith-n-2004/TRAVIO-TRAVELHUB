"""Run with --settings=config.test_settings to keep local profiles untouched."""
from contextlib import closing
from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from operators.models import OperatorApplication
from .models import Trip


class TripFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create(firebase_uid="admin", role="admin")
        self.owner = User.objects.create(firebase_uid="owner", role="operator")
        self.agency = OperatorApplication.objects.create(
            applicant=self.owner, approval_status="approved", reviewed_by=self.admin,
            reviewed_at=timezone.now(), agency_name="Coorg Tours",
        )
        self.start = (timezone.now().astimezone(ZoneInfo("Asia/Kolkata")) + timedelta(days=5)).replace(
            hour=1, minute=0, second=0, microsecond=0,
        )
        self.trip = Trip.objects.create(
            operator=self.owner, title="Coffee tour", destination="Coorg", category="Nature",
            departure_at=self.start, return_at=self.start + timedelta(days=1),
            price_per_person="2499.00", capacity=12, description="Walk", itinerary="Day trip",
        )
        self.public = "/api/trips/"
        self.detail = f"{self.public}{self.trip.pk}/"
        self.review = f"/api/admin/trips/{self.trip.pk}/"

    def approve(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(self.review + "approve/")
        self.client.force_authenticate(None)
        return response

    def hidden(self):
        self.assertEqual(self.client.get(self.public).json()["count"], 0)
        self.assertEqual(self.client.get(self.detail).status_code, 404)

    def test_photo_is_private_until_approved(self):
        with TemporaryDirectory() as folder, self.settings(MEDIA_ROOT=folder):
            self.client.force_authenticate(self.owner)
            edit = f"/api/operators/trips/{self.trip.pk}/"
            invalid = SimpleUploadedFile("fake.jpg", b"invalid", content_type="image/jpeg")
            self.assertEqual(self.client.patch(edit, {"cover": invalid}, format="multipart").status_code, 400)
            photo = BytesIO()
            Image.new("RGB", (1800, 900), "green").save(photo, "PNG")
            upload = SimpleUploadedFile("forest.png", photo.getvalue(), content_type="image/png")
            saved = self.client.patch(edit, {"cover": upload}, format="multipart")
            self.assertEqual(saved.status_code, 200)
            version = saved.json()["cover"]
            photo_url = "cover/?v=" + version
            self.assertTrue(version.endswith(".jpg"))
            with closing(self.client.get(edit + photo_url)) as response:
                self.assertEqual(response.status_code, 200)
                with Image.open(BytesIO(b"".join(response.streaming_content))) as result:
                    self.assertEqual(result.size, (1600, 800))
                    self.assertEqual(result.format, "JPEG")
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(self.detail + photo_url).status_code, 404)
            self.client.force_authenticate(self.admin)
            with closing(self.client.get(self.review + photo_url)) as response:
                self.assertEqual(response.status_code, 200)
            self.assertEqual(self.approve().status_code, 200)
            self.assertEqual(self.client.get(self.detail).json()["cover"], version)
            with closing(self.client.get(self.detail + photo_url)) as response:
                self.assertEqual(response.status_code, 200)
            self.client.force_authenticate(self.owner)
            with self.captureOnCommitCallbacks(execute=True):
                removed = self.client.patch(edit, {"cover": None}, format="json")
            self.assertEqual(removed.json()["approval_status"], "pending")
            self.assertIsNone(removed.json()["cover"])
            self.assertEqual(self.client.get(edit + photo_url).status_code, 404)

    def test_gallery_order_limits_and_review(self):
        def upload(colour):
            photo = BytesIO()
            Image.new("RGB", (40, 30), colour).save(photo, "PNG")
            return SimpleUploadedFile("photo.png", photo.getvalue(), content_type="image/png")

        with TemporaryDirectory() as folder, self.settings(MEDIA_ROOT=folder):
            self.client.force_authenticate(self.owner)
            edit = f"/api/operators/trips/{self.trip.pk}/"
            response = self.client.patch(edit, {
                "cover": upload("green"), "photos": [upload("red"), upload("blue")],
            }, format="multipart")
            self.assertEqual(response.status_code, 200)
            first, second = response.json()["gallery"]
            self.assertNotEqual(first, second)
            url = "cover/?v=" + first
            self.assertEqual(self.client.get(self.detail + url).status_code, 404)
            self.assertEqual(self.client.patch(edit, {"gallery": ["forged"]}, format="json").status_code, 400)
            self.assertEqual(self.client.patch(edit, {"remove_photos": ["other.jpg"]},
                                               format="json").status_code, 400)
            too_many = [upload("red") for _ in range(4)]
            self.assertEqual(self.client.patch(edit, {"photos": too_many}, format="multipart").status_code, 400)
            self.assertEqual(self.approve().status_code, 200)
            with closing(self.client.get(self.detail + url)) as image:
                self.assertEqual(image.status_code, 200)
            self.client.force_authenticate(self.owner)
            with self.captureOnCommitCallbacks(execute=True):
                edited = self.client.patch(edit, {
                    "cover": "", "remove_photos": [first], "photos": [upload("yellow")],
                }, format="multipart")
            self.assertEqual(edited.status_code, 200)
            self.assertIsNone(edited.json()["cover"])
            self.assertEqual(edited.json()["approval_status"], "pending")
            self.assertEqual(edited.json()["gallery"][0], second)
            self.assertEqual(len(edited.json()["gallery"]), 2)
            self.assertFalse(self.trip.cover.storage.exists(first))
            self.assertEqual(self.client.get(edit + url).status_code, 404)
            self.assertEqual(self.client.get(self.detail + "cover/?v=" + second).status_code, 404)

    def test_changed_trip_requires_another_review(self):
        self.client.force_authenticate(self.admin)
        snapshot = self.client.get(self.review).json()
        Trip.objects.filter(pk=self.trip.pk).update(capacity=20)
        result = self.client.post(self.review + "approve/", {"reviewed_trip": snapshot}, format="json")
        self.assertEqual(result.status_code, 409)
        self.hidden()

    def test_approval_and_duplicate(self):
        self.hidden()
        self.assertEqual(self.approve().status_code, 200)
        self.assertEqual(self.approve().status_code, 409)
        self.trip.refresh_from_db()
        self.assertEqual(self.trip.reviewed_by, self.admin)
        self.assertIsNotNone(self.trip.reviewed_at)
        result = self.client.get(self.detail).json()
        self.assertEqual(result["title"], self.trip.title)
        self.assertNotIn("rejection_reason", result)
        self.assertNotIn("reviewed_by_id", result)

    def test_reject_edit_and_resubmit(self):
        self.client.force_authenticate(self.admin)
        url = self.review + "reject/"
        self.assertEqual(self.client.post(url).status_code, 400)
        self.assertEqual(self.client.post(url, {"rejection_reason": "Add route"}).status_code, 200)
        self.hidden()
        self.client.force_authenticate(self.owner)
        url = f"/api/operators/trips/{self.trip.pk}/"
        self.assertEqual(self.client.get(url).json()["rejection_reason"], "Add route")
        data = self.client.patch(url, {"itinerary": "Updated route"}).json()
        self.assertEqual(data["approval_status"], "pending")
        self.assertEqual(data["rejection_reason"], "")
        self.hidden()

    def test_no_self_approval_or_public_writes(self):
        self.assertEqual(self.client.post(self.review + "approve/").status_code, 401)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(self.review + "approve/").status_code, 403)
        self.assertEqual(self.client.get("/api/admin/trips/").status_code, 403)
        self.assertEqual(self.client.post(self.public).status_code, 405)

    def test_filters_use_india_date_and_inclusive_prices(self):
        self.approve()
        filters = {"date": self.start.date().isoformat(), "min_price": "2499",
                   "max_price": "2499", "search": "coffee", "category": "nature",
                   "destination": "coorg"}
        self.assertEqual(self.client.get(self.public, filters).json()["count"], 1)
        for key, val in (("max_price", "2498"), ("min_price", "2500"), ("search", "sea"),
                         ("destination", "Goa"), ("category", "Trek"),
                         ("date", (self.start.date() - timedelta(days=1)).isoformat())):
            self.assertEqual(self.client.get(self.public, {key: val}).json()["count"], 0)

    def test_bad_filters(self):
        for params in ({"min_price": -1}, {"date": "bad"}, {"min_price": 9, "max_price": 1}):
            self.assertEqual(self.client.get(self.public, params).status_code, 400)

    def test_suspended_or_unapproved_operator_hidden(self):
        self.approve()
        self.owner.account_status = "suspended"
        self.owner.save()
        self.hidden()
        self.owner.account_status = "active"
        self.owner.save()
        self.agency.approval_status = "rejected"
        self.agency.rejection_reason = "Incomplete"
        self.agency.save()
        self.hidden()

    def test_cancelled_or_past_hidden(self):
        self.approve()
        self.trip.refresh_from_db()
        self.trip.cancelled_at = timezone.now()
        self.trip.save()
        self.hidden()
        self.trip.cancelled_at = None
        self.trip.departure_at = timezone.now() - timedelta(days=1)
        self.trip.save()
        self.hidden()

    def test_admin_command(self):
        claims = {"uid": "admin", "email": "admin@example.com", "email_verified": True}
        with patch("trips.management.commands.review_trip.sign_in", return_value={"idToken": "dummy"}), \
             patch("accounts.authentication.verify_firebase_token", return_value=claims), \
             patch("builtins.input", return_value="y"):
            call_command("review_trip")
            call_command("review_trip", str(self.trip.pk), "approve")
        self.assertEqual(self.client.get(self.detail).status_code, 200)
