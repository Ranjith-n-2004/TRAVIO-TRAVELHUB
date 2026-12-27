from django.contrib.auth.hashers import make_password
from django.views.decorators.cache import never_cache
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import FirebaseAuthentication, verified_claims
from .models import User


@api_view(["POST"])
@authentication_classes([])  # New travellers do not have a local account yet.
def register(request):
    """Create a local profile after the client signs in with Firebase."""
    try:
        claims = verified_claims(request)
    except AuthenticationFailed as error:
        return Response({"detail": error.detail}, status=401, headers={"WWW-Authenticate": "Bearer"})
    email = claims["email"]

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


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsAuthenticated])
def me(request):
    """Return only the signed-in user's profile, even if a different ID is supplied."""
    user = request.user
    return Response({
        "id": user.pk,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "account_status": user.account_status,
    })
