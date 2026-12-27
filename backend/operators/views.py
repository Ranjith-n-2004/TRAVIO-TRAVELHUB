from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from .models import OperatorApplication
from .serializers import OperatorApplicationSerializer


@api_view(["POST"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsAuthenticated])
def apply(request):
    # FirebaseAuthentication already checks that the local account is active.
    if request.user.role != User.Role.TRAVELLER:
        return Response({"detail": "Only travellers can apply."}, status=403)

    form = OperatorApplicationSerializer(data=request.data)
    form.is_valid(raise_exception=True)

    # Rejected applications have a NULL slot, so the traveller can try again.
    # MySQL's unique index protects get_or_create against simultaneous submissions.
    application, created = OperatorApplication.objects.filter(active_slot=True).get_or_create(
        applicant=request.user, defaults=form.validated_data,
    )
    if not created:
        return Response({"detail": "You already have an active application."}, status=409)

    # The model defaults to pending. Applying never grants operator permissions.
    return Response({"id": application.pk, "approval_status": application.approval_status}, status=201)
