from django.views.decorators.cache import never_cache
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from .models import OperatorApplication
from .permissions import IsTravioAdmin
from .serializers import AdminApplicationSerializer, OperatorApplicationSerializer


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


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def admin_applications(request):
    """List applications only after Firebase and the local admin role are verified."""
    # Fetch applicant names in the same query. The ID breaks ties in creation time.
    applications = OperatorApplication.objects.select_related("applicant").order_by(
        "-created_at", "-id"
    )
    # Return one page at a time so the list stays manageable as more agencies apply.
    pagination = PageNumberPagination()
    pagination.page_size = 20
    page = pagination.paginate_queryset(applications, request)
    data = AdminApplicationSerializer(page, many=True).data
    return pagination.get_paginated_response(data)
