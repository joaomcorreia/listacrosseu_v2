from io import BytesIO
from types import SimpleNamespace

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIRequestFactory, force_authenticate

from listings.api.operations import OperationsMicrositeDefaultsView
from listings.microsite_defaults import resolved_appearance
from listings.models import MicrositeSectionDefault


class OperationsDefaultsTests(TestCase):
    def request(self, method, data, *, staff=True, multipart=False):
        req = getattr(APIRequestFactory(), method)("/api/operations/microsite-defaults/", data,
                                                  format="multipart" if multipart else "json")
        force_authenticate(req, user=SimpleNamespace(is_authenticated=True, is_staff=staff))
        return OperationsMicrositeDefaultsView.as_view()(req)

    def test_partial_update_inheritance_and_permissions(self):
        edit = {"section_key": "about", "background_mode": "gradient", "gradient_direction": "to right",
                "gradient_color_1": "#123456", "gradient_color_2": "#654321", "text_color": "#ABCDEF",
                "border_width": 0, "available_to_businesses": False}
        self.assertEqual(self.request("put", edit, staff=False).status_code, 403)
        self.assertEqual(self.request("put", edit).status_code, 200)
        self.assertEqual(self.request("put", {"section_key": "about", "overlay_opacity": 0.25}).status_code, 200)
        default = resolved_appearance("about")
        for key, value in edit.items():
            if key != "section_key":
                self.assertEqual(default[key], value)
        custom = resolved_appearance("about", {"background_color": "#EEEEEE", "border_width": 3})
        self.assertEqual(custom["background_mode"], "color")
        self.assertEqual(custom["border_width"], 3)
        self.assertEqual(custom["overlay_opacity"], 0.25)
        self.assertEqual(self.request("put", {"section_key": "about", "border_width": 18}).status_code, 400)
        self.assertEqual(MicrositeSectionDefault.objects.get(section_key="about").border_width, 0)

    @override_settings(STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}})
    def test_background_upload(self):
        stream = BytesIO()
        Image.new("RGB", (3, 3)).save(stream, "PNG")
        image = SimpleUploadedFile("fixture.png", stream.getvalue(), content_type="image/png")
        response = self.request("post", {"section_key": "faq", "image": image}, multipart=True)
        self.assertEqual(response.status_code, 200)
        row = MicrositeSectionDefault.objects.get(section_key="faq")
        self.assertTrue(row.background_image.endswith(".webp"))
        self.assertIsNone(row.background_mode)
        self.assertIsNone(row.text_color)
        self.assertTrue(row.available_to_businesses)
