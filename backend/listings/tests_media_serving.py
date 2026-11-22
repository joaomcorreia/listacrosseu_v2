from pathlib import Path
from tempfile import TemporaryDirectory

from django.test import RequestFactory, SimpleTestCase
from django.views.static import serve


class PublicMediaServingTests(SimpleTestCase):
    def test_nested_webp_media_uses_image_webp_content_type(self):
        with TemporaryDirectory() as temp_root:
            image = Path(temp_root) / "country_media" / "thumbnails" / "test.webp"
            image.parent.mkdir(parents=True)
            image.write_bytes(b"RIFF\x04\x00\x00\x00WEBP")

            response = serve(
                RequestFactory().get("/media/country_media/thumbnails/test.webp"),
                "country_media/thumbnails/test.webp",
                document_root=temp_root,
            )
            try:
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response["Content-Type"], "image/webp")
            finally:
                response.close()
