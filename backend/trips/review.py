from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.viewsets import ReadOnlyModelViewSet

from accounts.authentication import FirebaseAuthentication
from operators.permissions import IsTravioAdmin
from .discovery import eligible_trips
from .covers import CoverMixin
from .models import Trip
from .serializers import ReviewTripSerializer
from .views import TripPages


@method_decorator(never_cache, name="dispatch")
class AdminTrips(CoverMixin, ReadOnlyModelViewSet):
    authentication_classes = [FirebaseAuthentication]
    permission_classes = [IsTravioAdmin]
    serializer_class = ReviewTripSerializer
    pagination_class = TripPages

    def get_queryset(self):
        trips = Trip.objects.filter(cancelled_at=None)
        if self.action == "list" and "status" in self.request.query_params:
            status = self.request.query_params["status"]
            if status not in Trip.Status.values:
                raise ValidationError({"status": "Choose pending, approved or rejected."})
            trips = trips.filter(approval_status=status)
        return trips.order_by("-created_at", "-id")

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._review(pk, Trip.Status.APPROVED)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        reason = request.data.get("rejection_reason") if isinstance(request.data, dict) else None
        if not isinstance(reason, str) or not reason.strip():
            raise ValidationError({"rejection_reason": "Give the operator a reason."})
        return self._review(pk, Trip.Status.REJECTED, reason.strip())

    @transaction.atomic
    def _review(self, pk, decision, reason=""):
        # Serialize competing decisions and edits by locking the same trip row.
        trip = get_object_or_404(self.get_queryset().select_for_update(), pk=pk)
        if trip.operator_id == self.request.user.pk:
            return Response({"detail": "You cannot review your own trip."}, status=403)
        if trip.approval_status != Trip.Status.PENDING:
            return Response({"detail": "Trip already reviewed."}, status=409)
        # The operator may have edited this departure while the admin was reading.
        # Compare the visible details under the same lock as the decision.
        body = self.request.data
        if isinstance(body, dict) and "reviewed_trip" in body:
            if body["reviewed_trip"] != self.get_serializer(trip).data:
                return Response({"detail": "Trip changed. Refresh and review it again."}, status=409)
        if decision == Trip.Status.APPROVED and not eligible_trips().filter(pk=pk).exists():
            return Response({"detail": "Check departure and operator eligibility."}, status=409)

        trip.approval_status = decision
        trip.reviewed_by = self.request.user
        trip.reviewed_at = timezone.now()
        trip.rejection_reason = reason
        trip.save(update_fields=["approval_status", "reviewed_by", "reviewed_at", "rejection_reason"])
        return Response({"id": trip.pk, "approval_status": decision})
