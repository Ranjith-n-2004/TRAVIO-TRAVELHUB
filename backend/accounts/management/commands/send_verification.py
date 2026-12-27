from django.core.management.base import BaseCommand, CommandError

from accounts.firebase import verify_firebase_token
from ..firebase_client import firebase_request, sign_in


class Command(BaseCommand):
    help = "Send a Firebase verification email to your existing test account."

    def handle(self, *args, **options):
        token = sign_in()["idToken"]
        try:
            claims = verify_firebase_token(token)
        except Exception:
            raise CommandError("Could not verify sign-in for this Firebase project.") from None
        if claims.get("email_verified"):
            self.stdout.write("Email already verified.")
            return

        # Firebase sends the link to the signed-in account, never an arbitrary address.
        firebase_request("sendOobCode", {"requestType": "VERIFY_EMAIL", "idToken": token})
        self.stdout.write("Verification email requested. Check your inbox and spam folder.")
