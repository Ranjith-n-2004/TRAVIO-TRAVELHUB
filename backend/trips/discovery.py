from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.viewsets import ReadOnlyModelViewSet

from accounts.models import User
from operators.models import OperatorApplication
from .covers import CoverMixin
from .models import Trip
from .serializers import PublicTripSerializer, TripFilters
from .views import TripPages


def eligible_trips():
    # Check the operator on every lookup so suspension also hides existing listings.
    return Trip.objects.filter(
        cancelled_at=None, departure_at__gt=timezone.now(),
        operator__role=User.Role.OPERATOR, operator__account_status=User.Status.ACTIVE,
        operator__operator_applications__approval_status=OperatorApplication.Status.APPROVED,
    )


class PublicTrips(CoverMixin, ReadOnlyModelViewSet):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = PublicTripSerializer
    pagination_class = TripPages

    def get_queryset(self):
        # The detail route uses the same visibility rules as search.
        # Count confirmed participants for every result in one query.
        trips = eligible_trips().filter(approval_status=Trip.Status.APPROVED).annotate(
            available_capacity=F("capacity") - Sum(
                "bookings__participant_count", filter=Q(bookings__booking_status="confirmed"), default=0,
            ),
        )
        if self.action != "list":
            return trips

        form = TripFilters(data=self.request.query_params)
        form.is_valid(raise_exception=True)
        filters = form.validated_data
        if term := filters.get("search"):
            trips = trips.filter(Q(title__icontains=term) | Q(destination__icontains=term))
        for key, lookup in (
            ("destination", "destination__iexact"), ("category", "category__iexact"),
            ("min_price", "price_per_person__gte"), ("max_price", "price_per_person__lte"),
        ):
            if key in filters:
                trips = trips.filter(**{lookup: filters[key]})
        if day := filters.get("date"):
            # India midnight through the next midnight, even when UTC dates differ.
            start = datetime.combine(day, time.min, tzinfo=ZoneInfo("Asia/Kolkata"))
            trips = trips.filter(departure_at__gte=start, departure_at__lt=start + timedelta(days=1))
        return trips.order_by("departure_at", "id")
