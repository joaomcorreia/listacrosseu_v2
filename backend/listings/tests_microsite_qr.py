from unittest.mock import patch

import qrcode
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient


@override_settings(ALLOWED_HOSTS=["testserver", "localhost", "127.0.0.1"])
class MicroSiteQrEndpointTests(SimpleTestCase):
    def test_png_and_svg_encode_only_the_canonical_public_url(self):
        client = APIClient()
        encoded = []
        original_add_data = qrcode.QRCode.add_data

        def capture_add_data(instance, data, *args, **kwargs):
            encoded.append(data)
            return original_add_data(instance, data, *args, **kwargs)

        with patch.object(qrcode.QRCode, "add_data", capture_add_data):
            png = client.get("/api/microsite/qr-code/", {"path": "/pt/netherlands/amsterdam/example", "format": "png"})
            svg = client.get("/api/microsite/qr-code/", {"path": "/nl/netherlands/amsterdam/example", "format": "svg"})

        self.assertEqual(png.status_code, 200)
        self.assertEqual(png["Content-Type"], "image/png")
        self.assertTrue(png["Content-Disposition"].startswith("attachment;"))
        self.assertGreater(len(png.content), 1000)
        self.assertEqual(svg.status_code, 200)
        self.assertEqual(svg["Content-Type"], "image/svg+xml")
        self.assertTrue(svg["Content-Disposition"].startswith("attachment;"))
        self.assertIn(b"<svg", svg.content)
        self.assertEqual(encoded, [
            "https://listacross.eu/pt/netherlands/amsterdam/example",
            "https://listacross.eu/nl/netherlands/amsterdam/example",
        ])

    def test_inline_image_defaults_to_inline_disposition(self):
        response = APIClient().get("/api/microsite/qr-code/", {"path": "/en/netherlands/amsterdam/example"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Disposition"].startswith("inline;"))

    def test_rejects_noncanonical_or_nonlocalized_targets(self):
        client = APIClient()
        for path in (
            "http://localhost:3012/en/example", "https://staging.listacross.eu/en/example",
            "/en//example", "/en/../admin", "/dashboard/private", "/en/example?draft=1",
        ):
            with self.subTest(path=path):
                response = client.get("/api/microsite/qr-code/", {"path": path, "format": "png"})
                self.assertEqual(response.status_code, 400)

    def test_rejects_unknown_image_format(self):
        response = APIClient().get("/api/microsite/qr-code/", {"path": "/en/example", "format": "pdf"})
        self.assertEqual(response.status_code, 400)
