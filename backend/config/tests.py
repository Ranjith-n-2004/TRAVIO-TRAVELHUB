from django.test import SimpleTestCase


# SimpleTestCase blocks database queries by default, keeping this check independent.
class HealthTests(SimpleTestCase):
    def test_get_returns_status(self):
        # The test client sends a request through Django without starting a server.
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        # Parse the JSON so differences in whitespace do not affect the comparison.
        self.assertEqual(response.json(), {"status": "ok"})

    def test_post_is_rejected(self):
        response = self.client.post("/api/health/")
        # HTTP 405 means the URL exists but does not accept this method.
        self.assertEqual(response.status_code, 405)
