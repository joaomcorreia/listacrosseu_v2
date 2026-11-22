from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, Category, City, Country


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class GeneratedWebsiteMediaTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        country = Country.objects.create(name="Media Country", code="MC", slug="media-country")
        city = City.objects.create(country=country, name="Media City", slug="media-city")
        category = Category.objects.create(name="Media Category", slug="media-category")
        owner = get_user_model().objects.create_user(username="media-owner", password="safe-password-123")
        self.business = Business.objects.create(name="Media Business", slug="media-business", country=country, city=city, category=category, tier="claimed")
        BusinessClaimRequest.objects.create(listing=self.business, name="Owner", email=owner.email, business_name=self.business.name, status="verified")
        self.client.force_authenticate(owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")

    def image(self, name="photo.png", fmt="PNG"):
        output = BytesIO()
        Image.new("RGB", (12, 12), "red").save(output, format=fmt)
        return SimpleUploadedFile(name, output.getvalue(), content_type=f"image/{fmt.lower()}")

    def test_owner_uploads_background_and_gallery_with_safe_url(self):
        background = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/media/", {"kind": "background", "section": "about", "image": self.image()}, format="multipart")
        self.assertEqual(background.status_code, 200)
        self.assertTrue(background.data["media_url"].startswith("/media/"))
        self.assertNotIn("127.0.0.1", background.data["media_url"])
        self.assertEqual(background.data["website"]["appearance"]["homepage"]["about"]["image"], background.data["media_url"])
        gallery = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/media/", {"kind": "gallery", "index": 0, "image": self.image("gallery.webp", "WEBP")}, format="multipart")
        self.assertEqual(gallery.status_code, 200)
        self.assertEqual(gallery.data["website"]["sections"]["gallery"]["items"][0], gallery.data["media_url"])

    def test_invalid_file_and_unauthorized_upload_are_rejected(self):
        invalid = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/media/", {"kind": "hero", "section": "hero", "image": SimpleUploadedFile("fake.png", b"not-an-image", content_type="image/png")}, format="multipart")
        self.assertEqual(invalid.status_code, 400)
        self.client.force_authenticate(None)
        denied = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/media/", {"kind": "hero", "section": "hero", "image": self.image()}, format="multipart")
        self.assertEqual(denied.status_code, 403)

    def test_replace_and_remove_gallery_media_preserve_order(self):
        endpoint = f"/api/dashboard/businesses/{self.business.id}/website/media/"
        first = self.client.post(endpoint, {"kind": "gallery", "index": 0, "image": self.image("one.png")}, format="multipart").data["media_url"]
        second = self.client.post(endpoint, {"kind": "gallery", "index": 1, "image": self.image("two.png")}, format="multipart").data["media_url"]
        replaced = self.client.post(endpoint, {"kind": "gallery", "index": 0, "image": self.image("replacement.png")}, format="multipart").data["media_url"]
        self.assertNotEqual(first, replaced)
        self.assertEqual(self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/").data["website"]["sections"]["gallery"]["items"], [replaced, second])
        removed = self.client.delete(f"{endpoint}?kind=gallery&index=0")
        self.assertEqual(removed.status_code, 200)
        self.assertEqual(removed.data["website"]["sections"]["gallery"]["items"], [second])

    def test_remove_background_restores_sparse_template_override(self):
        endpoint = f"/api/dashboard/businesses/{self.business.id}/website/media/"
        self.client.post(endpoint, {"kind": "background", "section": "faq", "image": self.image()}, format="multipart")
        removed = self.client.delete(f"{endpoint}?kind=background&section=faq&page=homepage")
        self.assertEqual(removed.status_code, 200)
        self.assertNotIn("faq", removed.data["website"].get("appearance", {}).get("homepage", {}))
