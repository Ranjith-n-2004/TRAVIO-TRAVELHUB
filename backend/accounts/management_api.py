from django.db import transaction
from django.db.models import OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from operators.models import OperatorApplication
from operators.permissions import IsTravioAdmin
from .authentication import FirebaseAuthentication
from .models import AccountStatusChange, User


def manageable_users():
    # Applicants still awaiting approval have the base traveller role.
    # Keep them in the application queue and protect all privileged accounts.
    return User.objects.filter(
        Q(role=User.Role.TRAVELLER, operator_signup=False) | Q(role=User.Role.OPERATOR),
        is_staff=False, is_superuser=False,
        account_status__in=[User.Status.ACTIVE, User.Status.SUSPENDED],
    )


class DirectoryFilters(serializers.Serializer):
    role = serializers.ChoiceField(choices=["traveller", "operator"])
    status = serializers.ChoiceField(choices=["active", "suspended"], required=False)
    search = serializers.CharField(max_length=150, required=False, allow_blank=True)


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def directory(request):
    filters = DirectoryFilters(data=request.query_params)
    filters.is_valid(raise_exception=True)
    params = filters.validated_data
    agency = OperatorApplication.objects.filter(applicant_id=OuterRef("pk"), approval_status="approved")
    latest = AccountStatusChange.objects.filter(account_id=OuterRef("pk")).order_by("-pk")
    users = manageable_users().filter(role=params["role"]).annotate(
        agency_name=Subquery(agency.values("agency_name")[:1]),
        last_reason=Subquery(latest.values("reason")[:1]),
        changed_at=Subquery(latest.values("created_at")[:1]),
        changed_by=Subquery(latest.values("actor_id")[:1]),
    )
    if status := params.get("status"):
        users = users.filter(account_status=status)
    if term := params.get("search"):
        users = users.filter(Q(name__icontains=term) | Q(email__icontains=term)
                             | Q(phone__icontains=term) | Q(agency_name__icontains=term))

    # Only return fields needed by this dashboard, never Firebase identifiers.
    rows = users.order_by("-pk").values(
        "id", "name", "email", "phone", "role", "account_status", "created_at",
        "agency_name", "last_reason", "changed_at", "changed_by",
    )
    pages = PageNumberPagination()
    pages.page_size = 20
    return pages.get_paginated_response(pages.paginate_queryset(rows, request))


class StatusInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["suspend", "reactivate"])
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500)

    def validate(self, attrs):
        if set(self.initial_data) - set(self.fields):
            raise serializers.ValidationError("Only an action and reason are allowed.")
        if attrs["action"] == "suspend" and not attrs.get("reason"):
            raise serializers.ValidationError("Enter a suspension reason.")
        return attrs


@never_cache
@api_view(["POST"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def change_status(request, pk):
    form = StatusInput(data=request.data)
    form.is_valid(raise_exception=True)
    suspend = form.validated_data["action"] == "suspend"
    target = User.Status.SUSPENDED if suspend else User.Status.ACTIVE
    with transaction.atomic():
        # Lock the account so two admins cannot record the same transition.
        user = get_object_or_404(manageable_users().select_for_update(), pk=pk)
        if user.account_status == target:
            return Response({"detail": "Status already changed. Refresh the list."}, status=409)
        # Existing reservations and trip approvals must survive suspension.
        user.account_status = target
        user.save(update_fields=["account_status"])
        AccountStatusChange.objects.create(
            account=user, actor=request.user, status=target,
            reason=form.validated_data.get("reason", ""),
        )
    return Response({"id": user.pk, "account_status": target})
