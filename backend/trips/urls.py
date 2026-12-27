from rest_framework.routers import SimpleRouter

from .views import OperatorTrips


# Generate collection and individual trip routes under /api/operators/trips/.
router = SimpleRouter()
router.register("", OperatorTrips, basename="operator-trip")
urlpatterns = router.urls
