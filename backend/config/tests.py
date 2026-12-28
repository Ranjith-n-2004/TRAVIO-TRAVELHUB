from django.test import SimpleTestCase


# SimpleTestCase blocks database queries by default, keeping this check independent.
class HealthTests(SimpleTestCase):
    def test_get_returns_status(self):
        # The test client sends a request through Django without starting a server.
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        # Parse the JSON so differences in whitespace do not affect the comparison.
        self.assertEqual(response.json(), {"status": "ok"})

    def test_browser_receives_json(self):
        # Browsers often prefer HTML but also accept other formats through */*.
        response = self.client.get("/api/health/", HTTP_ACCEPT="text/html,*/*;q=0.8")
        self.assertEqual(response["Content-Type"], "application/json")
        self.assertEqual(response.json(), {"status": "ok"})

    def test_post_is_rejected(self):
        response = self.client.post("/api/health/")
        # HTTP 405 means the URL exists but does not accept this method.
        self.assertEqual(response.status_code, 405)


class DefaultAccessTests(SimpleTestCase):
    def test_new_api_views_require_firebase(self):
        from rest_framework.decorators import api_view
        from rest_framework.test import APIRequestFactory

        @api_view(["GET"])
        def private_example(request):
            self.fail("An anonymous request reached a private view.")

        response = private_example(APIRequestFactory().get("/"))
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response["WWW-Authenticate"], "Bearer")
