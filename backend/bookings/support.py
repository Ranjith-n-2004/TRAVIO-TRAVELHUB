from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.response import Response

from accounts.authentication import FirebaseAuthentication
from operators.permissions import IsTravioAdmin
from .models import Booking, SupportRequest
from .views import BookingPages, CanBook


class SupportDetails(serializers.ModelSerializer):
    title = serializers.CharField(source="booking.trip.title")

    class Meta:
        model = SupportRequest
        fields = ("id", "booking_id", "title", "message", "created_at", "reply", "replied_at")
        read_only_fields = fields


class MessageInput(serializers.Serializer):
    message = serializers.CharField(max_length=1500)


def paginate(request, rows):
    pages = BookingPages()
    page = pages.paginate_queryset(rows.select_related("booking__trip").order_by("-pk"), request)
    return pages.get_paginated_response(SupportDetails(page, many=True).data)


@never_cache
@api_view(["GET", "POST"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([CanBook])
def booking_support(request, pk):
    # Cancelled reservations can still need help.
    booking = get_object_or_404(Booking, pk=pk, traveller=request.user)
    if request.method == "GET":
        return paginate(request, booking.support_requests.all())
    form = MessageInput(data=request.data)
    form.is_valid(raise_exception=True)
    row = booking.support_requests.create(message=form.validated_data["message"])
    return Response(SupportDetails(row).data, status=201)


@never_cache
@api_view(["GET"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def inbox(request):
    status = request.query_params.get("status", "open")
    if status not in ("open", "answered"):
        return Response({"detail": "Choose open or answered."}, status=400)
    return paginate(request, SupportRequest.objects.filter(replied_at__isnull=status == "open"))


@never_cache
@api_view(["POST"])
@authentication_classes([FirebaseAuthentication])
@permission_classes([IsTravioAdmin])
def reply(request, pk):
    form = MessageInput(data=request.data)
    form.is_valid(raise_exception=True)
    with transaction.atomic():
        # Two administrators may be looking at the same unanswered question.
        row = get_object_or_404(SupportRequest.objects.select_for_update(), pk=pk)
        if row.replied_at:
            return Response({"detail": "Already answered. Refresh the inbox."}, status=409)
        row.reply = form.validated_data["message"]
        row.replied_by = request.user
        row.replied_at = timezone.now()
        row.save(update_fields=["reply", "replied_by", "replied_at"])
    return Response(SupportDetails(row).data)
