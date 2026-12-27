import os

from django.contrib.contenttypes.models import ContentType
from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction
from django.db.models import Q
from firebase_admin.exceptions import FirebaseError
from google.auth.exceptions import GoogleAuthError

from accounts.firebase import verify_firebase_token
from accounts.models import User
from ..firebase_client import sign_in


@transaction.atomic
def create_first_admin(uid, email):
    # Lock one stable row for this model. Two setup commands cannot both
    # pass the first-admin check, even when the users table starts empty.
    ContentType.objects.select_for_update().get(app_label="accounts", model="user")
    if User.objects.filter(role=User.Role.ADMIN).exists():
        raise CommandError("A TRAVIO administrator already exists.")
    if User.objects.filter(Q(firebase_uid=uid) | Q(email__iexact=email)).exists():
        raise CommandError("Use a separate Firebase account with no TRAVIO profile.")

    # Only this local command grants the initial marketplace role.
    # Django staff and superuser permissions remain disabled.
    admin = User(firebase_uid=uid, email=email, role=User.Role.ADMIN)
    admin.set_unusable_password()
    admin.save(force_insert=True)


class Command(BaseCommand):
    help = "Set up the first TRAVIO administrator using a separate verified Firebase login."

    def handle(self, *args, **options):
        if os.getenv("FIREBASE_AUTH_EMULATOR_HOST"):
            raise CommandError("Use a real Firebase account for administrator setup.")
        login = sign_in()
        try:
            claims = verify_firebase_token(login["idToken"])
        except (FirebaseError, GoogleAuthError, ValueError):
            raise CommandError("Could not verify the Firebase sign-in. No changes made.") from None

        # Trust only the verified token for both the identity and the email.
        email = claims.get("email")
        uid = claims.get("uid")
        if not uid or not email or claims.get("email_verified") is not True:
            raise CommandError("Verify the administrator email before continuing.")

        self.stdout.write(f"First TRAVIO administrator: {email}")
        if input("Type CREATE ADMIN to confirm: ").strip() != "CREATE ADMIN":
            self.stdout.write("Cancelled. No changes made.")
            return
        try:
            create_first_admin(uid, email)
        except IntegrityError:
            raise CommandError("Could not create the administrator. No changes made.") from None
        self.stdout.write("TRAVIO administrator created.")
