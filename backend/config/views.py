from django.http import JsonResponse
from django.views.decorators.http import require_GET


# This decorator checks the HTTP method before the function runs.
# Only GET requests reach health(). Other methods receive HTTP 405.
@require_GET
def health(request):
    """Check that Django can respond without contacting a database or Firebase."""
    # Django passes the incoming request to every view. We need no data from it.
    # JsonResponse turns this Python dictionary into JSON and defaults to HTTP 200.
    return JsonResponse({"status": "ok"})
