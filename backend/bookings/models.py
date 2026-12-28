from django.conf import settings
from django.db import models


class Booking(models.Model):
    """A group reservation on a single departure. No individual seat assignments."""

    class Status(models.TextChoices):
        CONFIRMED = "confirmed", "Confirmed"
        CANCELLED = "cancelled", "Cancelled"

    traveller = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="bookings",
    )
    trip = models.ForeignKey("trips.Trip", on_delete=models.PROTECT, related_name="bookings")
    participant_count = models.PositiveIntegerField()
    # Older bookings have no recorded contact. New ones keep the details confirmed at checkout.
    traveller_name = models.CharField(max_length=150, blank=True, default="")
    traveller_phone = models.CharField(max_length=32, blank=True, default="")
    # Preserve the original INR amount when the operator changes future prices.
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    total_price = models.DecimalField(max_digits=20, decimal_places=2)
    booking_status = models.CharField(max_length=12, choices=Status, default=Status.CONFIRMED)
    payment_status = models.CharField(max_length=16, default="pending", editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["trip", "booking_status"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(participant_count__gt=0), name="booking_positive_count"),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0, total_price__gte=0), name="booking_nonnegative_prices",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(booking_status="confirmed", cancelled_at__isnull=True)
                    | models.Q(booking_status="cancelled", cancelled_at__isnull=False)
                ),
                name="booking_cancellation_status",
            ),
        ]


class SupportRequest(models.Model):
    # The reservation identifies the sender. Never trust a caller-supplied traveller ID.
    booking = models.ForeignKey(Booking, on_delete=models.PROTECT, related_name="support_requests")
    message = models.CharField(max_length=1500)
    created_at = models.DateTimeField(auto_now_add=True)
    reply = models.CharField(max_length=1500, blank=True)
    replied_at = models.DateTimeField(null=True, blank=True)
    replied_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
        related_name="support_replies",
    )
