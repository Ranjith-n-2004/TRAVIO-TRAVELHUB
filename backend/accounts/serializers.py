from rest_framework import serializers

from .models import User


class ProfileSerializer(serializers.ModelSerializer):
    # The owner can see these fields, but only name and phone are editable.
    class Meta:
        model = User
        fields = ("id", "name", "phone", "email", "role", "account_status")
        read_only_fields = ("id", "email", "role", "account_status")
        extra_kwargs = {"name": {"allow_blank": False}}

    def validate(self, attrs):
        # Reject the entire request if it contains even one forbidden field.
        # Otherwise DRF would silently ignore a requested role or email change.
        forbidden = set(self.initial_data) - {"name", "phone"}
        if forbidden:
            raise serializers.ValidationError("Only name and phone can be edited.")
        if not attrs:
            raise serializers.ValidationError("Provide a name or phone number.")
        return attrs

    def validate_phone(self, value):
        # Allow people to remove their contact number with an empty string.
        # Keep the optional country prefix and strip spaces and hyphens.
        if not value:
            return ""
        number = value.replace(" ", "").replace("-", "")
        digits = number.removeprefix("+")
        if not (digits.isascii() and digits.isdigit() and 7 <= len(digits) <= 15):
            raise serializers.ValidationError("Enter 7 to 15 digits with an optional leading +.")
        return number

    def update(self, instance, validated_data):
        # A partial save leaves unrelated changes, such as admin approval, intact.
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save(update_fields=list(validated_data))
        return instance
