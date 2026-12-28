from rest_framework.decorators import api_view, authentication_classes, permission_classes, renderer_classes
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response


# Only GET calls health(). REST Framework handles OPTIONS and rejects POST with 405.
@api_view(["GET"])
# Keep the response in JSON even when a browser prefers HTML.
@renderer_classes([JSONRenderer])
# This public check needs no user lookup, even if a browser sends a session cookie.
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Check that Django can respond without contacting a database or Firebase."""
    # Response holds Python data. JSONRenderer converts it to JSON after the view returns.
    return Response({"status": "ok"})
