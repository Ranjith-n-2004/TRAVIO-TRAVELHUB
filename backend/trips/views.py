from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from operators.models import OperatorApplication
from .covers import CoverMixin, save_gallery
from .models import Trip
from .serializers import OperatorListingSerializer, TripSerializer


class IsApprovedOperator(BasePermission):
    def has_permission(self, request, view):
        # FirebaseAuthentication has already blocked inactive accounts.
        user = request.user
        return (
            user.is_authenticated and user.role == User.Role.OPERATOR
            and user.operator_applications.filter(
                approval_status=OperatorApplication.Status.APPROVED,
            ).exists()
        )


class TripPages(PageNumberPagination):
    page_size = 20


class OperatorTrips(CoverMixin, viewsets.ModelViewSet):
    authentication_classes = [FirebaseAuthentication]
    permission_classes = [IsApprovedOperator]
    serializer_class = TripSerializer
    pagination_class = TripPages
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_class(self):
        return OperatorListingSerializer if self.action == "list" else TripSerializer

    def get_queryset(self):
        # Filtering here also protects detail URLs, even if someone guesses a trip ID.
        trips = Trip.objects.filter(operator=self.request.user, cancelled_at=None)
        if self.action == "list":
            from bookings.models import Booking

            # One reservation can cover several people. Cancelled groups use no capacity.
            confirmed = Q(bookings__booking_status=Booking.Status.CONFIRMED)
            trips = trips.annotate(
                confirmed_groups=Count("bookings", filter=confirmed),
                booked_people=Sum("bookings__participant_count", filter=confirmed, default=0),
            )
        if self.action in ("partial_update", "destroy"):
            trips = trips.select_for_update()
        return trips.order_by("departure_at", "id")

    @transaction.atomic
    def perform_create(self, serializer):
        save_gallery(serializer, operator=self.request.user)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        # Lock the current trip until validation and the write both finish.
        return super().partial_update(request, *args, **kwargs)

    def perform_update(self, serializer):
        from bookings.services import confirmed_count

        # partial_update already holds the trip lock, just like a reservation.
        capacity = serializer.validated_data.get("capacity")
        if capacity is not None and capacity < confirmed_count(serializer.instance):
            raise ValidationError({"capacity": "Capacity cannot be below confirmed participants."})
        # Changed details need a fresh administrator review before publication.
        previous = serializer.instance.cover
        save_gallery(
            serializer, approval_status=Trip.Status.PENDING, reviewed_at=None,
            reviewed_by=None, rejection_reason="",
        )

        # Wait for the database commit before removing a replaced file.
        if previous and previous.name != serializer.instance.cover.name:
            transaction.on_commit(lambda: previous.storage.delete(previous.name), robust=True)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        return super().destroy(request, *args, **kwargs)

    def perform_destroy(self, instance):
        from bookings.models import Booking

        if instance.departure_at <= timezone.now():
            raise ValidationError("A departed trip cannot be cancelled.")
        # Preserve the departure for booking history and hide it from active lists.
        instance.cancelled_at = timezone.now()
        instance.save(update_fields=["cancelled_at"])
        # Cancel remaining reservations in the same transaction as the trip.
        instance.bookings.filter(booking_status=Booking.Status.CONFIRMED).update(
            booking_status=Booking.Status.CANCELLED, cancelled_at=instance.cancelled_at,
        )
