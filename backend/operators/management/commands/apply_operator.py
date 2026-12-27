from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.urls import reverse

from accounts.management.firebase_client import sign_in
from accounts.models import User
from operators.models import OperatorApplication


class Command(BaseCommand):
    help = "Submit an operator application and check its status and the applicant's role."

    def handle(self, *args, **options):
        login = sign_in()
        # Only the three agency fields come from the user. Firebase identifies the applicant.
        details = {
            "agency_name": input("Agency name: ").strip(),
            "contact_number": input("Contact number: ").strip(),
            "business_details": input("Business details: ").strip(),
        }
        if input("Submit this application to MySQL? [y/N] ").strip().lower() != "y":
            self.stdout.write("Application cancelled.")
            return

        # Call the actual API in this process. No separate Django server is required.
        response = Client(HTTP_HOST="localhost").post(
            reverse("operator-apply"), details, content_type="application/json",
            HTTP_AUTHORIZATION="Bearer " + login["idToken"],
        )
        if response.status_code != 201:
            body = response.json()
            raise CommandError(f"HTTP {response.status_code}: {body.get('detail', body)}")

        # Read back the saved row and its owner together instead of trusting the response.
        application = OperatorApplication.objects.select_related("applicant").filter(
            pk=response.json()["id"], applicant__firebase_uid=login["localId"],
        ).first()
        if application is None:
            raise CommandError("Could not confirm the saved application for this account.")

        self.stdout.write(f"HTTP 201 - Application ID {application.pk}")
        self.stdout.write(f"Status: {application.approval_status}")
        self.stdout.write(f"Role: {application.applicant.role}")
        if (application.approval_status != OperatorApplication.Status.PENDING
                or application.applicant.role != User.Role.TRAVELLER):
            raise CommandError("Unexpected status or role. Check the saved record before continuing.")
