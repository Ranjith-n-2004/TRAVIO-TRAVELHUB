from django.db.models import OuterRef, Subquery
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from operators.models import OperatorApplication
from trips.views import IsApprovedOperator
from .models import Booking
from .serializers import TravellerBooking, OperatorBookingDetails, ReservationInput
from .services import cancel_booking, reserve


class CanBook(BasePermission):
    message = "Sign in with a separate traveller account for personal bookings."

    def has_permission(self, request, view):
        # Applicants have no operator privileges yet, but chose a business account.
        user = request.user
        return user.is_authenticated and user.role == User.Role.TRAVELLER and not user.operator_signup


class BookingPages(PageNumberPagination):
    page_size = 20


@method_decorator(never_cache, name="dispatch")
class BookingHistory(viewsets.ReadOnlyModelViewSet):
    authentication_classes = [FirebaseAuthentication]
    pagination_class = BookingPages

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        # get_object uses the caller's scoped queryset before any write.
        booking = cancel_booking(self.get_object())
        return Response(self.get_serializer(self.get_queryset().get(pk=booking.pk)).data)


class MyBookings(BookingHistory):
    permission_classes = [CanBook]
    serializer_class = TravellerBooking

    def get_queryset(self):
        agency = OperatorApplication.objects.filter(
            applicant_id=OuterRef("trip__operator_id"), approval_status="approved",
            applicant__account_status=User.Status.ACTIVE, applicant__role=User.Role.OPERATOR,
        )
        return Booking.objects.filter(traveller=self.request.user).select_related("trip").annotate(
            agency_name=Subquery(agency.values("agency_name")[:1]),
            agency_phone=Subquery(agency.values("contact_number")[:1]),
        ).order_by("-id")

    def create(self, request):
        form = ReservationInput(data=request.data)
        form.is_valid(raise_exception=True)
        booking = reserve(request.user, **form.validated_data)
        return Response(self.get_serializer(self.get_queryset().get(pk=booking.pk)).data, status=201)


class OperatorBookings(BookingHistory):
    permission_classes = [IsApprovedOperator]
    serializer_class = OperatorBookingDetails

    def get_queryset(self):
        # Apply the ownership check even when a trip ID is supplied by the browser.
        bookings = Booking.objects.filter(trip__operator=self.request.user)
        if self.action == "list" and "trip_id" in self.request.query_params:
            trip_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1).run_validation(
                self.request.query_params["trip_id"]
            )
            bookings = bookings.filter(trip_id=trip_id)
        return bookings.select_related(
            "trip", "traveller",
        ).order_by("-id")
