from io import BytesIO
import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from listings.models import Country


class OperationsCountryMediaTests(TestCase):
    def test_uploaded_country_image_succeeds_when_optional_thumbnail_generation_fails(self):
        staff = get_user_model().objects.create_user(username="country-media-ops", password="test-password", is_staff=True)
        client = APIClient()
        client.force_authenticate(staff)
        country = Country.objects.create(name="Synthetic Country", code="XY", slug="synthetic-country")
        output = BytesIO()
        Image.new("RGB", (16, 16), "navy").save(output, format="PNG")
        upload = SimpleUploadedFile("country.png", output.getvalue(), content_type="image/png")
        temporary_media = tempfile.TemporaryDirectory()
        self.addCleanup(temporary_media.cleanup)
        with override_settings(MEDIA_ROOT=temporary_media.name), patch(
            "listings.api.operations.build_country_thumbnail", side_effect=OSError("thumbnail storage unavailable")
        ):
            response = client.post(f"/api/operations/countries/{country.pk}/media/", {"image": upload}, format="multipart")
            self.assertEqual(response.status_code, 200, response.data)
            country.refresh_from_db()
            self.assertTrue(country.image.name)
            self.assertTrue(country.image.storage.exists(country.image.name))
            self.assertEqual(response.data["image_url"], country.image.url)
