from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models


class Trip(models.Model):
    """One departure on any day of the week, with a shared participant limit."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="operated_trips",
    )
    # Ordered storage keys for up to five additional photos. Only Django sets these.
    gallery = models.JSONField(default=list, blank=True, editable=False)
    cover = models.FileField(upload_to="trip-covers/", blank=True)
    title = models.CharField(max_length=180)
    destination = models.CharField(max_length=150)
    category = models.CharField(max_length=80)
    description = models.TextField()
    itinerary = models.TextField()
    departure_at = models.DateTimeField()
    return_at = models.DateTimeField()
    # Store INR exactly. Capacity counts people, with no individual seat records.
    price_per_person = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(0)],
    )
    capacity = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    created_at = models.DateTimeField(auto_now_add=True)
    approval_status = models.CharField(
        max_length=10, choices=Status, default=Status.PENDING, editable=False,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="trip_reviews",
        null=True, blank=True, editable=False,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True, editable=False)
    rejection_reason = models.TextField(blank=True, editable=False)
    cancelled_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(capacity__gt=0), name="trip_positive_capacity"),
            models.CheckConstraint(condition=models.Q(price_per_person__gte=0), name="trip_nonnegative_price"),
            models.CheckConstraint(
                condition=models.Q(return_at__gt=models.F("departure_at")), name="trip_valid_dates",
            ),
        ]
        indexes = [
            models.Index(fields=["approval_status", "destination", "departure_at"]),
        ]
