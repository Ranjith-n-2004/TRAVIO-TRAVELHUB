from firebase_admin import auth, exceptions
from google.auth.exceptions import GoogleAuthError
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import APIException, AuthenticationFailed, PermissionDenied

from .firebase import verify_firebase_token
from .models import User


class FirebaseUnavailable(APIException):
    status_code = 503
    default_detail = "Firebase is temporarily unavailable."


def verified_claims(request):
    """Verify the same Bearer token for registration and protected requests."""
    parts = get_authorization_header(request).split()
    invalid = "A valid Firebase ID token is required."
    if len(parts) != 2 or parts[0].lower() != b"bearer":
        raise AuthenticationFailed(invalid)

    try:
        claims = verify_firebase_token(parts[1].decode("ascii"))
    except (auth.InvalidIdTokenError, auth.UserDisabledError, auth.UserNotFoundError, ValueError):
        raise AuthenticationFailed(invalid) from None
    except (exceptions.FirebaseError, GoogleAuthError):
        # Stop before touching MySQL when Google cannot verify the identity.
        raise FirebaseUnavailable() from None

    if not claims.get("email") or claims.get("email_verified") is not True:
        raise PermissionDenied("Verify your email before continuing.")
    return claims


class FirebaseAuthentication(BaseAuthentication):
    def authenticate_header(self, request):
        # Tell clients which authorization scheme to use after a 401 response.
        return "Bearer"

    def authenticate(self, request):
        claims = verified_claims(request)
        try:
            # Always read current permissions from MySQL. Only registration creates users.
            user = User.objects.get(firebase_uid=claims["uid"])
        except User.DoesNotExist:
            # A missing profile can be created. A suspended profile must stay blocked.
            raise PermissionDenied({
                "code": "profile_missing", "detail": "Register your traveller profile first."
            }) from None
        if not user.is_active:
            raise PermissionDenied("Account is not active.")

        # DRF sets request.user to this profile. We do not retain the raw token.
        return user, None
