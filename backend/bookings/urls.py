from rest_framework.routers import SimpleRouter

from .views import MyBookings, OperatorBookings


router = SimpleRouter()
router.register("bookings", MyBookings, basename="booking")
router.register("operators/bookings", OperatorBookings, basename="operator-booking")
urlpatterns = router.urls
