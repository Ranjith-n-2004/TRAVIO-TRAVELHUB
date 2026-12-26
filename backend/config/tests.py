from django.test import SimpleTestCase


class HealthTests(SimpleTestCase):
    def test_get_returns_status(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_post_is_rejected(self):
        response = self.client.post("/api/health/")
        self.assertEqual(response.status_code, 405)
