from django.db import transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException

from trips.discovery import eligible_trips
from trips.models import Trip
from .models import Booking


class BookingConflict(APIException):
    status_code = 409


def confirmed_count(trip):
    return trip.bookings.filter(booking_status=Booking.Status.CONFIRMED).aggregate(
        participants=Sum("participant_count", default=0)
    )["participants"]


@transaction.atomic
def reserve(traveller, trip_id, participant_count, traveller_name, traveller_phone):
    # Lock first. Two customers competing for the last places must take turns.
    trip = get_object_or_404(Trip.objects.select_for_update(), pk=trip_id)
    if trip.approval_status != Trip.Status.APPROVED or not eligible_trips().filter(pk=trip_id).exists():
        raise BookingConflict("This departure is unavailable.")
    remaining = trip.capacity - confirmed_count(trip)
    if participant_count > remaining:
        raise BookingConflict(f"Only {remaining} places remain.")

    # Use the locked price, never a total supplied by the browser.
    return Booking.objects.create(
        traveller=traveller, trip=trip, participant_count=participant_count,
        traveller_name=traveller_name, traveller_phone=traveller_phone,
        unit_price=trip.price_per_person, total_price=trip.price_per_person * participant_count,
    )


@transaction.atomic
def cancel_booking(booking):
    # Use the same lock order as edits and trip cancellation to avoid races.
    trip = Trip.objects.select_for_update().get(pk=booking.trip_id)
    booking = Booking.objects.select_for_update().get(pk=booking.pk)
    if booking.booking_status == Booking.Status.CANCELLED:
        return booking
    if trip.departure_at <= timezone.now():
        raise BookingConflict("This trip has already departed.")
    booking.booking_status = Booking.Status.CANCELLED
    booking.cancelled_at = timezone.now()
    booking.save(update_fields=["booking_status", "cancelled_at"])
    return booking
