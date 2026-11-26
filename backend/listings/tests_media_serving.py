from io import BytesIO
import importlib
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings
from django.test import Client, RequestFactory, SimpleTestCase, override_settings
from django.urls import clear_url_caches
from django.views.static import serve
from PIL import Image

from config.settings.base import build_database_config


class PublicMediaServingTests(SimpleTestCase):
    def test_windows_absolute_sqlite_url_preserves_drive_letter(self):
        if os.name != "nt":
            self.skipTest("Windows drive-path normalization only applies on Windows")
        configured = build_database_config(
            "sqlite:///C:/projects/recovery/backend/.codex-recovery.sqlite3",
            conn_max_age=0,
            ssl_require=False,
        )
        self.assertEqual(
            configured["NAME"],
            "C:/projects/recovery/backend/.codex-recovery.sqlite3",
        )

    def test_media_root_uses_release_independent_workspace_media_directory(self):
        self.assertEqual(
            Path(settings.MEDIA_ROOT).resolve(),
            (Path(settings.BASE_DIR).parent / "media").resolve(),
        )

    def test_jpeg_png_and_webp_keep_image_content_types(self):
        formats = {
            "test.jpg": ("JPEG", "image/jpeg"),
            "test.png": ("PNG", "image/png"),
            "test.webp": ("WEBP", "image/webp"),
        }
        with TemporaryDirectory() as temp_root:
            for filename, (image_format, expected_type) in formats.items():
                image_bytes = BytesIO()
                Image.new("RGB", (8, 8), "blue").save(image_bytes, format=image_format)
                image_path = Path(temp_root) / filename
                image_path.write_bytes(image_bytes.getvalue())
                response = serve(
                    RequestFactory().get(f"/media/{filename}"),
                    filename,
                    document_root=temp_root,
                )
                try:
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response["Content-Type"], expected_type)
                finally:
                    response.close()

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

    def test_explicit_local_media_route_works_with_debug_disabled(self):
        with TemporaryDirectory() as temp_root:
            image_path = Path(temp_root) / "business_backgrounds" / "test.webp"
            image_path.parent.mkdir(parents=True)
            image_bytes = BytesIO()
            Image.new("RGB", (8, 8), "blue").save(image_bytes, format="WEBP")
            image_path.write_bytes(image_bytes.getvalue())
            urls = importlib.import_module("listacrosseu_backend.urls")
            try:
                with override_settings(
                    DEBUG=False,
                    DJANGO_SERVE_LOCAL_MEDIA=True,
                    SECURE_SSL_REDIRECT=False,
                    MEDIA_ROOT=temp_root,
                ):
                    importlib.reload(urls)
                    clear_url_caches()
                    response = Client().get("/media/business_backgrounds/test.webp")
                    try:
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response["Content-Type"], "image/webp")
                    finally:
                        response.close()
            finally:
                importlib.reload(urls)
                clear_url_caches()
