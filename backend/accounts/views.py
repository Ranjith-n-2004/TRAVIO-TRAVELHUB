from django.contrib.auth.hashers import make_password
from django.views.decorators.cache import never_cache
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .authentication import FirebaseAuthentication, verified_claims
from .models import User
from .serializers import ProfileSerializer


@api_view(["POST"])
@authentication_classes([])  # New travellers do not have a local account yet.
# Registration verifies the token below before a local profile exists.
@permission_classes([AllowAny])
def register(request):
    """Create a local profile after the client signs in with Firebase."""
    try:
        claims = verified_claims(request)
    except AuthenticationFailed as error:
        return Response({"detail": error.detail}, status=401, headers={"WWW-Authenticate": "Bearer"})
    email = claims["email"]
    # Existing clients default to traveller. Retries never change an existing account.
    if not isinstance(request.data, dict):
        return Response({"detail": "Expected an account type."}, status=400)
    signup = request.data.get("signup_type", "traveller")
    if signup not in ("traveller", "operator"):
        return Response({"detail": "Choose Traveller or Operator."}, status=400)

    # Only the verified UID identifies the account. Ignore all client-supplied
    # roles and IDs. The unique UID protects against simultaneous retries.
    user, created = User.objects.get_or_create(
        firebase_uid=claims["uid"],
        # get_or_create skips create_user, so explicitly disable password login.
        defaults={
            "email": email, "password": make_password(None),
            "operator_signup": signup == "operator",
        },
    )
    if not user.is_active:
        return Response({"detail": "Account is not active."}, status=403)

    return Response({"id": user.pk, "role": user.role}, status=201 if created else 200)


@never_cache
@api_view(["GET", "PATCH"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsAuthenticated])
def me(request):
    """Use only the profile selected by the verified Firebase UID."""
    if request.method == "PATCH":
        # partial=True keeps omitted fields unchanged.
        profile = ProfileSerializer(request.user, data=request.data, partial=True)
        profile.is_valid(raise_exception=True)
        profile.save()
    else:
        profile = ProfileSerializer(request.user)
    return Response(profile.data)
