from rest_framework import serializers

from accounts.phone import normalize_phone
from .models import Booking


class ReservationInput(serializers.Serializer):
    trip_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    participant_count = serializers.IntegerField(min_value=1, max_value=2**32 - 1)

    traveller_name = serializers.CharField(max_length=150)
    traveller_phone = serializers.CharField(max_length=32)

    def validate_traveller_phone(self, value):
        return normalize_phone(value)

    def validate(self, attrs):
        # The server owns pricing, identity and status. No seat fields are accepted.
        if set(self.initial_data) - set(self.fields):
            raise serializers.ValidationError("Send only trip ID, group size, contact name and phone.")
        return attrs


class BookingDetails(serializers.ModelSerializer):
    title = serializers.CharField(source="trip.title")
    departure_at = serializers.DateTimeField(source="trip.departure_at")

    class Meta:
        model = Booking
        fields = (
            "id", "trip_id", "title", "departure_at", "participant_count", "unit_price",
            "traveller_name", "traveller_phone", "total_price", "booking_status", "payment_status", "created_at", "cancelled_at",
        )
        read_only_fields = fields


class OperatorBookingDetails(BookingDetails):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Keep the previous profile lookup only for reservations made before checkout contacts.
        if not instance.traveller_name and not instance.traveller_phone:
            data["traveller_name"] = instance.traveller.name
            data["traveller_phone"] = instance.traveller.phone
        return data


class TravellerBooking(BookingDetails):
    # Business contact information belongs only on the customer's booking.
    agency_name = serializers.CharField(read_only=True, allow_null=True)
    agency_phone = serializers.CharField(read_only=True, allow_null=True)
    destination = serializers.CharField(source="trip.destination")
    return_at = serializers.DateTimeField(source="trip.return_at")

    class Meta(BookingDetails.Meta):
        fields = BookingDetails.Meta.fields + ("agency_name", "agency_phone", "destination", "return_at")
        read_only_fields = fields
