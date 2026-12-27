from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class OperatorApplication(models.Model):
    """Keep each request separate from the user's current permissions."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    # One traveller can apply again after a rejection. Keep the earlier decisions.
    applicant = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="operator_applications",
    )
    agency_name = models.CharField(max_length=150)
    contact_number = models.CharField(max_length=32)
    business_details = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    # Submission alone never changes the traveller's role.
    approval_status = models.CharField(
        max_length=10, choices=Status, default=Status.PENDING, editable=False,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="operator_reviews", null=True, blank=True, editable=False,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True, editable=False)
    rejection_reason = models.TextField(blank=True, editable=False)

    # MySQL allows multiple NULL values in a unique index. Only pending and
    # approved rows take the single active slot for each applicant.
    active_slot = models.GeneratedField(
        expression=models.Case(
            models.When(approval_status="rejected", then=models.Value(None)),
            default=models.Value(True),
            output_field=models.BooleanField(),
        ),
        output_field=models.BooleanField(),
        db_persist=True,
        null=True,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["applicant", "active_slot"], name="one_active_operator_application",
            ),
            # Even a direct database write must provide a complete review.
            models.CheckConstraint(
                name="valid_operator_review",
                condition=(
                    Q(approval_status="pending", reviewed_by__isnull=True,
                      reviewed_at__isnull=True, rejection_reason="")
                    | (
                        Q(reviewed_by__isnull=False, reviewed_at__isnull=False)
                        & ~Q(reviewed_by=models.F("applicant"))
                        & (
                            Q(approval_status="approved", rejection_reason="")
                            | (Q(approval_status="rejected") & ~Q(rejection_reason=""))
                        )
                    )
                ),
            ),
        ]

    def clean(self):
        # Give a useful validation message before sending a rejection to MySQL.
        if self.approval_status == self.Status.REJECTED and not self.rejection_reason.strip():
            raise ValidationError({"rejection_reason": "Explain why the application was rejected."})
