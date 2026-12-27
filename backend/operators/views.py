from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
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
    if request.user.role != User.Role.TRAVELLER or not request.user.operator_signup:
        return Response({"detail": "An operator signup is required to apply."}, status=403)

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
    # Filter before pagination so older pending requests are still visible.
    if "status" in request.query_params:
        status = request.query_params["status"]
        if status not in OperatorApplication.Status.values:
            return Response({"detail": "Choose pending, approved or rejected."}, status=400)
        applications = applications.filter(approval_status=status)
    # Return one page at a time so the list stays manageable as more agencies apply.
    pagination = PageNumberPagination()
    pagination.page_size = 20
    page = pagination.paginate_queryset(applications, request)
    data = AdminApplicationSerializer(page, many=True).data
    return pagination.get_paginated_response(data)


@api_view(["POST"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def review_application(request, pk, *, approve):
    """The URL selects the decision. The token identifies the reviewer."""
    reason = ""
    if not approve:
        reason = request.data.get("rejection_reason") if isinstance(request.data, dict) else None
        if not isinstance(reason, str) or not reason.strip():
            return Response({"detail": "A rejection reason is required."}, status=400)
        reason = reason.strip()

    # Lock the application before checking its status. A second administrator
    # must wait for the first decision and cannot overwrite it.
    with transaction.atomic():
        application = get_object_or_404(OperatorApplication.objects.select_for_update(), pk=pk)
        if application.applicant_id == request.user.pk:
            return Response({"detail": "You cannot review your own application."}, status=403)
        if application.approval_status != OperatorApplication.Status.PENDING:
            return Response({"detail": "This application has already been reviewed."}, status=409)

        if approve:
            applicant = User.objects.select_for_update().get(pk=application.applicant_id)
            if not applicant.is_active or applicant.role != User.Role.TRAVELLER:
                return Response({"detail": "Only active travellers can become operators."}, status=409)
            # Update only the role. If saving the review fails, MySQL rolls this back.
            applicant.role = User.Role.OPERATOR
            applicant.save(update_fields=["role"])
            application.approval_status = OperatorApplication.Status.APPROVED
        else:
            # Rejection releases the application slot and leaves the user untouched.
            application.approval_status = OperatorApplication.Status.REJECTED

        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.rejection_reason = reason
        application.save(update_fields=[
            "approval_status", "reviewed_by", "reviewed_at", "rejection_reason",
        ])

    return Response({"id": application.pk, "approval_status": application.approval_status})


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsAuthenticated])
def my_application(request):
    # Always use the authenticated account. A reapplication supersedes old reviews.
    latest = OperatorApplication.objects.filter(applicant=request.user).order_by(
        "-created_at", "-pk",
    ).values(
        "id", "agency_name", "contact_number", "business_details",
        "approval_status", "created_at", "rejection_reason",
    ).first()
    return Response({"application": latest, "role": request.user.role})
