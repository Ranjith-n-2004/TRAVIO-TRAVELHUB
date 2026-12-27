from datetime import date
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from .models import Trip


class TripSerializer(serializers.ModelSerializer):
    class Meta:
        model = Trip
        fields = (
            "id", "title", "destination", "category", "description", "itinerary",
            "departure_at", "return_at", "price_per_person", "capacity",
            "approval_status", "created_at", "rejection_reason",
        )
        read_only_fields = ("id", "approval_status", "created_at", "rejection_reason")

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


class OperatorListingSerializer(TripSerializer):
    confirmed_groups = serializers.IntegerField(read_only=True)
    booked_people = serializers.IntegerField(read_only=True)

    class Meta(TripSerializer.Meta):
        fields = TripSerializer.Meta.fields + ("confirmed_groups", "booked_people")
        read_only_fields = fields


class PublicTripSerializer(serializers.ModelSerializer):
    available_capacity = serializers.IntegerField(read_only=True)

    # Explicit fields keep private review notes out of both public endpoints.
    class Meta:
        model = Trip
        fields = (
            "id", "title", "destination", "category", "description", "itinerary",
            "departure_at", "return_at", "price_per_person", "capacity", "available_capacity",
        )
        read_only_fields = fields


class ReviewTripSerializer(TripSerializer):
    class Meta(TripSerializer.Meta):
        fields = TripSerializer.Meta.fields + ("operator_id", "reviewed_at", "reviewed_by_id")
        read_only_fields = fields


class TripFilters(serializers.Serializer):
    search = serializers.CharField(max_length=180, required=False)
    destination = serializers.CharField(max_length=150, required=False)
    category = serializers.CharField(max_length=80, required=False)
    date = serializers.DateField(required=False)
    min_price = serializers.DecimalField(10, 2, min_value=Decimal("0"), required=False)
    max_price = serializers.DecimalField(10, 2, min_value=Decimal("0"), required=False)

    def validate_date(self, value):
        if value.year < 1001 or value == date.max:
            raise serializers.ValidationError("Choose a valid departure date.")
        return value

    def validate(self, attrs):
        if "max_price" in attrs and attrs.get("min_price", 0) > attrs["max_price"]:
            raise serializers.ValidationError("Minimum price cannot exceed maximum price.")
        return attrs
