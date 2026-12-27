from django.utils import timezone
from rest_framework import serializers

from .models import Trip


class TripSerializer(serializers.ModelSerializer):
    class Meta:
        model = Trip
        fields = (
            "id", "title", "destination", "category", "description", "itinerary",
            "departure_at", "return_at", "price_per_person", "capacity",
            "approval_status", "created_at",
        )
        read_only_fields = ("id", "approval_status", "created_at")

    def validate(self, attrs):
        # A client cannot choose an operator or change a review decision.
        editable = set(self.fields) - set(self.Meta.read_only_fields)
        if set(self.initial_data) - editable or not attrs:
            raise serializers.ValidationError("Supply only editable trip details.")

        # PATCH may change only one date. Compare it with the existing other date.
        start = attrs.get("departure_at", getattr(self.instance, "departure_at", None))
        end = attrs.get("return_at", getattr(self.instance, "return_at", None))
        if start <= timezone.now():
            raise serializers.ValidationError({"departure_at": "Choose a future departure."})
        if end <= start:
            raise serializers.ValidationError({"return_at": "Return must be after departure."})
        return attrs
