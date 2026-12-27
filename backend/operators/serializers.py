from rest_framework import serializers

from accounts.phone import normalize_phone
from .models import OperatorApplication


class OperatorApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OperatorApplication
        fields = ("agency_name", "contact_number", "business_details")

    def validate(self, attrs):
        # Reject attempts to supply an applicant ID or approve the application.
        if set(self.initial_data) - set(self.fields):
            raise serializers.ValidationError("Submit only the three agency fields.")
        return attrs

    def validate_contact_number(self, value):
        return normalize_phone(value)


class AdminApplicationSerializer(serializers.ModelSerializer):
    # Expose the fields needed for review without serializing the entire user.
    applicant_name = serializers.CharField(source="applicant.name", read_only=True)

    class Meta:
        model = OperatorApplication
        fields = (
            "id", "applicant_id", "applicant_name", "agency_name", "contact_number",
            "business_details", "approval_status", "created_at", "reviewed_by_id",
            "reviewed_at", "rejection_reason",
        )
        read_only_fields = fields
