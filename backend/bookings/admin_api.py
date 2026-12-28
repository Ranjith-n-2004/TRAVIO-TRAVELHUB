"""Read-only marketplace reporting for authenticated TRAVIO administrators."""
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from accounts.models import User
from operators.models import OperatorApplication
from operators.permissions import IsTravioAdmin
from trips.discovery import eligible_trips
from trips.models import Trip
from .models import Booking
from .serializers import OperatorBookingDetails


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def overview(request):
    # A group is one booking. Only confirmed groups contribute places and value.
    confirmed = Q(booking_status=Booking.Status.CONFIRMED)
    totals = Booking.objects.aggregate(
        bookings=Count("id"),
        confirmed=Count("id", filter=confirmed),
        cancelled=Count("id", filter=Q(booking_status=Booking.Status.CANCELLED)),
        participants=Sum("participant_count", filter=confirmed, default=0),
        booking_value=Sum("total_price", filter=confirmed, default=0),
    )
    # The original price is stored on each booking. Payment may still be pending.
    totals["booking_value"] = format(totals["booking_value"], ".2f")
    totals.update(User.objects.filter(account_status=User.Status.ACTIVE).aggregate(
        travellers=Count("pk", filter=Q(role=User.Role.TRAVELLER, operator_signup=False)),
        operators=Count("pk", filter=Q(role=User.Role.OPERATOR)),
    ))
    totals["published"] = eligible_trips().filter(approval_status=Trip.Status.APPROVED).count()
    totals["pending_trips"] = Trip.objects.filter(
        approval_status=Trip.Status.PENDING, cancelled_at=None,
    ).count()
    totals["pending_applications"] = OperatorApplication.objects.filter(
        approval_status=OperatorApplication.Status.PENDING,
    ).count()
    return Response(totals)


class AdminBooking(OperatorBookingDetails):
    agency = serializers.CharField(read_only=True, allow_null=True)
    operator_id = serializers.IntegerField(source="trip.operator_id")
    destination = serializers.CharField(source="trip.destination")

    class Meta(OperatorBookingDetails.Meta):
        fields = OperatorBookingDetails.Meta.fields + (
            "traveller_id", "operator_id", "agency", "destination",
        )
        read_only_fields = fields


class BookingFilters(serializers.Serializer):
    status = serializers.ChoiceField(choices=Booking.Status.values, required=False)
    search = serializers.CharField(max_length=150, required=False, allow_blank=True)


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def all_bookings(request):
    form = BookingFilters(data=request.query_params)
    form.is_valid(raise_exception=True)
    filters = form.validated_data
    agency = OperatorApplication.objects.filter(
        applicant_id=OuterRef("trip__operator_id"), approval_status="approved",
    )
    # Keep cancelled and historical departures in the admin record.
    rows = Booking.objects.select_related("trip", "traveller").annotate(
        agency=Subquery(agency.values("agency_name")[:1])
    )
    if status := filters.get("status"):
        rows = rows.filter(booking_status=status)
    if term := filters.get("search"):
        match = (Q(trip__title__icontains=term) | Q(trip__destination__icontains=term)
                 | Q(agency__icontains=term) | Q(traveller_name__icontains=term)
                 | Q(traveller_phone__icontains=term) | Q(traveller__name__icontains=term)
                 | Q(traveller__phone__icontains=term))
        number = term.removeprefix("#")
        if number.isascii() and number.isdigit() and int(number) < 2**63:
            match = Q(pk=int(number)) if term.startswith("#") else match | Q(pk=int(number))
        rows = rows.filter(match)
    pages = PageNumberPagination()
    pages.page_size = 20
    page = pages.paginate_queryset(rows.order_by("-id"), request)
    return pages.get_paginated_response(AdminBooking(page, many=True).data)
