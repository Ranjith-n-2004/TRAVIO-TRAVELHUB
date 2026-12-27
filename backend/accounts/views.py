from django.contrib.auth.hashers import make_password
from firebase_admin import auth, exceptions
from google.auth.exceptions import GoogleAuthError
from rest_framework.authentication import get_authorization_header
from rest_framework.decorators import api_view, authentication_classes
from rest_framework.response import Response

from .firebase import verify_firebase_token
from .models import User


@api_view(["POST"])
@authentication_classes([])  # Registration uses a Firebase token before a Django user exists.
def register(request):
    """Create a local profile after the client signs in with Firebase."""
    unauthorized = Response(
        {"detail": "A valid Firebase ID token is required."},
        status=401,
        headers={"WWW-Authenticate": "Bearer"},
    )
    parts = get_authorization_header(request).split()
    if len(parts) != 2 or parts[0].lower() != b"bearer":
        return unauthorized

    try:
        claims = verify_firebase_token(parts[1].decode("ascii"))
    except (auth.InvalidIdTokenError, auth.UserDisabledError, auth.UserNotFoundError, ValueError):
        return unauthorized
    except (exceptions.FirebaseError, GoogleAuthError):
        # Verification could not finish. Stop before touching the user table.
        return Response({"detail": "Firebase is temporarily unavailable."}, status=503)

    # An ID token proves who signed in. Email ownership requires a separate check.
    email = claims.get("email")
    if not email or claims.get("email_verified") is not True:
        return Response({"detail": "Verify your email before registering."}, status=403)

    # Only the verified UID identifies the account. Ignore all client-supplied
    # roles and IDs. The unique UID protects against simultaneous retries.
    user, created = User.objects.get_or_create(
        firebase_uid=claims["uid"],
        # get_or_create skips create_user, so explicitly disable password login.
        defaults={"email": email, "password": make_password(None)},
    )
    if not user.is_active:
        return Response({"detail": "Account is not active."}, status=403)

    return Response({"id": user.pk, "role": user.role}, status=201 if created else 200)
