from copy import deepcopy
import json
from pathlib import Path
import tempfile
from unittest.mock import patch

from django.conf import settings
from django.test import SimpleTestCase, override_settings

from .services.generated_engine import attach_to_existing_draft, validate_document


@override_settings(
    ROOT_URLCONF="listings.generated_engine_local_urls",
    GENERATED_ENGINE_LOCAL=True,
    DEBUG=True,
    GENERATED_ENGINE_FIXTURE=Path(__file__).resolve().parents[2] / "frontend" / "src" / "components" / "generated-engine" / "demo.json",
)
class GeneratedEngineProofTests(SimpleTestCase):
    def setUp(self):
        self.document = json.loads(settings.GENERATED_ENGINE_FIXTURE.read_text(encoding="utf-8"))
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.override = override_settings(GENERATED_ENGINE_STORE=Path(self.temp.name) / "website.json")
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.headers = {"HTTP_X_GENERATED_ENGINE_LOCAL": "1", "REMOTE_ADDR": "127.0.0.1"}

    def get(self):
        return self.client.get("/document/", **self.headers)

    def put(self, document, revision):
        return self.client.put("/document/", json.dumps(document), content_type="application/json", HTTP_IF_MATCH=revision, **self.headers)

    def test_single_and_four_languages_share_structure_and_facts(self):
        before = validate_document(self.document)
        self.document["languages"]["enabled"] = ["en", "pt", "nl", "fr"]
        after = validate_document(self.document)
        self.assertEqual(before["shared"], after["shared"])
        self.assertEqual(before["sections"], after["sections"])
        self.assertEqual(len(after["sections"]), 11)
        self.assertEqual(len({item["hero"]["title"] for item in after["localized"].values()}), 4)
        self.assertIn("Raízes", after["localized"]["pt"]["hero"]["body"])

    def test_invalid_language_configurations(self):
        for enabled, primary in [([], "en"), (["en", "en"], "en"), (["en", "pt", "fr", "nl", "de"], "en"), (["en"], "fr"), (["xx"], "xx")]:
            with self.subTest(enabled=enabled):
                self.document["languages"] = {"primary": primary, "enabled": enabled}
                with self.assertRaises(ValueError):
                    validate_document(self.document)

    def test_shared_content_cannot_leak_into_localized_text(self):
        for field, value in [("phone", "123"), ("media", []), ("enabled", False), ("price", 5)]:
            document = deepcopy(self.document)
            document["localized"]["pt"]["hero"][field] = value
            with self.assertRaises(ValueError):
                validate_document(document)

    def test_layout_and_media_validation(self):
        mutations = [
            lambda d: d["sections"][1].update(id="header"),
            lambda d: d["sections"][1].update(type="unsupported"),
            lambda d: d["sections"][1]["media"].append("missing"),
            lambda d: d["sections"][1]["appearance"].update(image="https://remote.example/image.jpg"),
            lambda d: d["sections"][1]["appearance"].update(image="javascript:alert(1)"),
            lambda d: d["sections"][1]["appearance"].update(background="red;position:fixed"),
            lambda d: d["sections"][1]["appearance"].update(overlay=2),
            lambda d: d["shared"]["hours"][0].update(opens="25:99"),
            lambda d: d["shared"]["location"].update(latitude=float("nan")),
        ]
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                document = deepcopy(self.document)
                mutate(document)
                with self.assertRaises(ValueError):
                    validate_document(document)

    def test_draft_round_trip_and_conflict_detection(self):
        original = self.get().json()
        self.document["localized"]["pt"]["hero"]["title"] = "Uma nova mesa"
        response = self.put(self.document, original["revision"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.get().json()["document"], self.document)
        self.assertEqual(self.put(original["document"], original["revision"]).status_code, 409)
        self.assertEqual(self.get().json()["document"], self.document)

    def test_invalid_save_preserves_existing_draft(self):
        original = self.get().json()
        self.document["published"] = True
        self.assertEqual(self.put(self.document, original["revision"]).status_code, 400)
        self.assertEqual(self.get().json(), original)

    def test_local_gate_rejects_browser_cross_origin_and_nonloopback(self):
        self.assertEqual(self.client.get("/document/").status_code, 404)
        self.assertEqual(self.client.get("/document/", HTTP_ORIGIN="https://example.com", **self.headers).status_code, 404)
        self.assertEqual(self.client.get("/document/", HTTP_X_GENERATED_ENGINE_LOCAL="1", REMOTE_ADDR="192.168.1.5").status_code, 404)
        with override_settings(GENERATED_ENGINE_LOCAL=False):
            self.assertEqual(self.get().status_code, 404)
        with override_settings(DEBUG=False):
            self.assertEqual(self.get().status_code, 404)

    def test_publish_and_payment_routes_do_not_exist(self):
        for path in ("/publish/", "/payments/", "/api/dashboard/businesses/1/website/publish/"):
            self.assertEqual(self.client.post(path, **self.headers).status_code, 404)

    def test_suggestions_reuse_context_without_mutating_draft_or_calling_provider(self):
        original = self.get().json()
        with patch("listings.services.ai_suggestions.generate_field_suggestion") as provider:
            proposals = []
            for attempt in (0, 1):
                response = self.client.post("/suggest/", json.dumps({"document": self.document, "target": {"sectionId": "hero", "field": "title"}, "language": "pt", "current_value": "Texto do proprietário", "attempt": attempt}), content_type="application/json", **self.headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["source"], "local-fixture")
                proposals.append(response.json()["suggestion"])
            provider.assert_not_called()
        self.assertNotEqual(*proposals)
        self.assertEqual(self.get().json(), original)

    def test_existing_draft_attachment_preserves_snapshot_and_entitlements(self):
        existing = {"published_snapshot": {"old": True}, "billing": {"active": False}, "sections": {"hero": {"title": "Owner text"}}}
        before = deepcopy(existing)
        next_draft = attach_to_existing_draft(existing, self.document)
        self.assertEqual(existing, before)
        self.assertEqual({key: value for key, value in next_draft.items() if key != "engine_v2"}, before)
        self.assertEqual(next_draft["engine_v2"], self.document)
