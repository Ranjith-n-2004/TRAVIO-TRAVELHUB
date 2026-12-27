from rest_framework import serializers


def normalize_phone(value):
    """Use the same format for profile and agency contact numbers."""
    number = value.replace(" ", "").replace("-", "")
    digits = number.removeprefix("+")
    if not (digits.isascii() and digits.isdigit() and 7 <= len(digits) <= 15):
        raise serializers.ValidationError("Enter 7 to 15 digits with an optional leading +.")
    return number
