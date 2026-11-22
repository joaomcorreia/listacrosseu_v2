from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework.test import APIClient
from hero_settings.models import HeroEffectSettings


class HeroEditorApiTests(APITestCase):
    def test_scene_save_does_not_overwrite_concurrent_flag_changes(self):
        from ui.api.serializers import HeroEffectSettingsSerializer
        obj = HeroEffectSettings.get_solo()
        serializer = HeroEffectSettingsSerializer(obj, data={"scene_settings": {"nightOverlayColor": "#000000"}}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        positions = {"pt": {"x": 31.123456, "y": 64.654321}}
        HeroEffectSettings.objects.filter(pk=obj.pk).update(flag_positions=positions)
        serializer.save()
        obj.refresh_from_db()
        self.assertEqual(obj.flag_positions, positions)

    def test_scene_controls_persist_preserving_legacy_settings_and_all_flags(self):
        staff = get_user_model().objects.create_user(username="scene-staff", password="pw", is_staff=True)
        self.client.force_login(staff)
        obj = HeroEffectSettings.get_solo()
        positions = {code: {"x": 30.123 + i, "y": 20.456 + i} for i, code in enumerate(["pt", "es", "fr", "be", "nl", "de", "ie", "uk", "it", "se", "fi", "dk", "ee", "lv", "lt", "pl", "cz", "sk", "at", "ch", "hu", "ro", "bg", "gr", "cy"])}
        obj.flag_positions = positions
        obj.scene_settings = {"nightOpacity": 1, "starCount": 98, "starsEnabled": True}
        obj.save()
        settings = {"nightOverlayColor": "#000000", "nightOverlayIntensity": .45, "starDensity": "low", "celestialEnabled": True}
        self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"scene_settings": settings}, format="json").status_code, 200)
        data = APIClient().get("/api/ui/hero-effects/").data
        self.assertEqual(data["flag_positions"], positions)
        self.assertEqual(data["scene_settings"], {"nightOpacity": 1, "starCount": 98, "starsEnabled": True, **settings})
        self.client.patch("/api/ui/hero-effects/", {"scene_settings": {"starsEnabled": False, "celestialEnabled": False}}, format="json")
        obj.refresh_from_db()
        self.assertFalse(obj.scene_settings["starsEnabled"])
        self.assertFalse(obj.scene_settings["celestialEnabled"])
        self.assertEqual(obj.flag_positions, positions)

    def test_scene_rejects_unsafe_values_and_persisted_preview_time(self):
        staff = get_user_model().objects.create_user(username="scene-validation", password="pw", is_staff=True)
        self.client.force_login(staff)
        for scene in ({"nightOverlayColor": "red; background: url(x)"}, {"nightOverlayIntensity": .81}, {"nightOverlayIntensity": True}, {"starDensity": "extreme"}, {"celestialEnabled": 1}, {"previewMinutes": 600}, {"heroTime": 17}):
            with self.subTest(scene=scene):
                self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"scene_settings": scene}, format="json").status_code, 400)

    def test_public_read_and_staff_only_write(self):
        response = self.client.get("/api/ui/hero-effects/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["editor_allowed"])
        self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"scene_settings": {}}, format="json").status_code, 403)
        staff = get_user_model().objects.create_user(username="hero-staff", password="pw", is_staff=True)
        self.client.force_login(staff)
        response = self.client.patch("/api/ui/hero-effects/", {"scene_settings": {"starsEnabled": False}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["scene_settings"]["starsEnabled"], False)

    def test_regular_user_cannot_edit(self):
        user = get_user_model().objects.create_user(username="hero-user", password="pw")
        self.client.force_login(user)
        self.assertFalse(self.client.get("/api/ui/hero-effects/").data["editor_allowed"])
        self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"flag_positions": {"pt": {"x": 20, "y": 40}}}, format="json").status_code, 403)

    def test_positions_persist_and_reset_without_changing_content(self):
        staff = get_user_model().objects.create_user(username="hero-editor", password="pw", is_staff=True)
        self.client.force_login(staff)
        obj = HeroEffectSettings.get_solo()
        original = (obj.enabled, obj.opacity, obj.intensity)
        positions = {"pt": {"x": 31.25, "y": 57.5}}
        self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"flag_positions": positions, "scene_settings": {"starCount": 12}}, format="json").status_code, 200)
        obj.refresh_from_db()
        self.assertEqual(obj.flag_positions, positions)
        self.assertEqual((obj.enabled, obj.opacity, obj.intensity), original)
        self.assertEqual(APIClient().get("/api/ui/hero-effects/").data["flag_positions"], positions)
        self.assertEqual(self.client.patch("/api/ui/hero-effects/", {"flag_positions": {}}, format="json").status_code, 200)
        obj.refresh_from_db()
        self.assertEqual(obj.flag_positions, {})
        self.assertEqual(obj.scene_settings, {"starCount": 12})

    def test_invalid_settings_do_not_persist(self):
        staff = get_user_model().objects.create_user(username="hero-validation", password="pw", is_staff=True)
        self.client.force_login(staff)
        for payload in [{"flag_positions": []}, {"flag_positions": {"pt": {"x": -1, "y": 20}}}, {"flag_positions": {"pt": {"x": "20", "y": 20}}}, {"scene_settings": {"starCount": 121}}, {"scene_settings": {"starsEnabled": "yes"}}]:
            with self.subTest(payload=payload):
                self.assertEqual(self.client.patch("/api/ui/hero-effects/", payload, format="json").status_code, 400)
        self.assertEqual(HeroEffectSettings.get_solo().flag_positions, {})

    def test_staff_session_requires_csrf_and_auth_response_is_not_cached(self):
        staff = get_user_model().objects.create_user(username="hero-csrf", password="pw", is_staff=True)
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(staff)
        response = client.get("/api/ui/hero-effects/")
        self.assertTrue(response.data["editor_allowed"])
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(client.patch("/api/ui/hero-effects/", {"flag_positions": {}}, format="json").status_code, 403)
        self.assertEqual(client.patch("/api/ui/hero-effects/", {"flag_positions": {}}, format="json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value).status_code, 200)
