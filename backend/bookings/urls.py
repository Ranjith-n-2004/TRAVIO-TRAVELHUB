from django.urls import path
from rest_framework.routers import SimpleRouter

from . import support
from .views import MyBookings, OperatorBookings


router = SimpleRouter()
router.register("bookings", MyBookings, basename="booking")
router.register("operators/bookings", OperatorBookings, basename="operator-booking")
urlpatterns = [
    path("bookings/<int:pk>/support/", support.booking_support),
    path("admin/support/", support.inbox),
    path("admin/support/<int:pk>/reply/", support.reply),
] + router.urls
