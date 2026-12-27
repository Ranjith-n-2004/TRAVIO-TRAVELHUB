from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from trips.views import IsApprovedOperator
from .models import Booking
from .serializers import BookingDetails, OperatorBookingDetails, ReservationInput
from .services import cancel_booking, reserve


class CanBook(BasePermission):
    def has_permission(self, request, view):
        # Operators keep their personal traveller capabilities.
        return request.user.is_authenticated and request.user.role in (
            User.Role.TRAVELLER, User.Role.OPERATOR,
        )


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
        return Response(self.get_serializer(booking).data)


class MyBookings(BookingHistory):
    permission_classes = [CanBook]
    serializer_class = BookingDetails

    def get_queryset(self):
        return Booking.objects.filter(traveller=self.request.user).select_related("trip").order_by("-id")

    def create(self, request):
        form = ReservationInput(data=request.data)
        form.is_valid(raise_exception=True)
        booking = reserve(request.user, **form.validated_data)
        return Response(self.get_serializer(booking).data, status=201)


class OperatorBookings(BookingHistory):
    permission_classes = [IsApprovedOperator]
    serializer_class = OperatorBookingDetails

    def get_queryset(self):
        return Booking.objects.filter(trip__operator=self.request.user).select_related(
            "trip", "traveller",
        ).order_by("-id")
