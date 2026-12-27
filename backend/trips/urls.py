from rest_framework.routers import SimpleRouter

from .discovery import PublicTrips
from .review import AdminTrips
from .views import OperatorTrips


# Keep public, operator and administrator permissions on separate viewsets.
router = SimpleRouter()
router.register("operators/trips", OperatorTrips, basename="operator-trip")
router.register("admin/trips", AdminTrips, basename="admin-trip")
router.register("trips", PublicTrips, basename="public-trip")
urlpatterns = router.urls
