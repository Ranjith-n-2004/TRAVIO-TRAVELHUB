from rest_framework import serializers

from .models import Booking


class ReservationInput(serializers.Serializer):
    trip_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    participant_count = serializers.IntegerField(min_value=1, max_value=2**32 - 1)

    def validate(self, attrs):
        # The server owns pricing, identity and status. No seat fields are accepted.
        if set(self.initial_data) - set(self.fields):
            raise serializers.ValidationError("Send only trip_id and participant_count.")
        return attrs


class BookingDetails(serializers.ModelSerializer):
    title = serializers.CharField(source="trip.title")
    departure_at = serializers.DateTimeField(source="trip.departure_at")

    class Meta:
        model = Booking
        fields = (
            "id", "trip_id", "title", "departure_at", "participant_count", "unit_price",
            "total_price", "booking_status", "payment_status", "created_at", "cancelled_at",
        )
        read_only_fields = fields


class OperatorBookingDetails(BookingDetails):
    # Operators see the lead traveller for their own departures only.
    traveller_name = serializers.CharField(source="traveller.name")
    traveller_phone = serializers.CharField(source="traveller.phone")

    class Meta(BookingDetails.Meta):
        fields = BookingDetails.Meta.fields + ("traveller_name", "traveller_phone")
        read_only_fields = fields
