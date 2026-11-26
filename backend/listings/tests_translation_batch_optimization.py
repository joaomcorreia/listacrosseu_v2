import json
from contextlib import nullcontext
from copy import deepcopy
from unittest.mock import patch

from django.test import SimpleTestCase, TestCase, override_settings

from listings.models import Business, BusinessTranslation, Country
from listings.services.ai_suggestions import generate_website_translation
from listings.services.business_translation import digest, enqueue, extract_source, process_one


class TranslationBatchReconciliationTests(TestCase):
    def setUp(self):
        self.current = {
            "name": "Batch Fixture",
            "source_content_language": "en",
            "business_type": "Furniture repair",
            "description": "Careful repairs for local homes.",
            "about_rich": "<p>Our repair team works locally.</p>",
        }
        self.old = {**self.current, "description": "Older repair description."}
        self.business = Business.objects.create(
            name=self.current["name"],
            country=Country.objects.create(name="Belgium"),
            tier="claimed",
            premium_sidebar={"_claimed_listing": {
                "draft": deepcopy(self.current),
                "published": deepcopy(self.current),
                "site_languages": {"primary": "en", "enabled": ["en", "nl"]},
            }},
        )
        current_source = extract_source(self.current, "en")
        old_source = extract_source(self.old, "en")
        type_key = '["business","type"]'
        about_key = '["about","body"]'
        description_key = '["about","body"]'
        generated_old = {
            "value": "Meubelherstellingen",
            "source": digest(current_source["fields"][type_key]),
            "source_language": "en",
            "status": "generated",
        }
        stale_description = {
            "value": "Oude omschrijving",
            "source": digest(old_source["fields"][description_key]),
            "source_language": "en",
            "status": "generated",
        }
        manual = {
            "value": "Handmatig nagekeken",
            "source": digest(current_source["fields"][about_key]),
            "source_language": "en",
            "status": "owner-edited",
        }
        state = {"channels": {
            "draft": {
                **old_source,
                "status": "pending",
                "targets": {"nl": {type_key: generated_old, description_key: stale_description}},
                "active_targets": ["nl"],
            },
            "published": {
                **current_source,
                "status": "done",
                "targets": {"nl": {about_key: manual}},
            },
        }}
        self.job = BusinessTranslation.objects.create(business=self.business, status="pending", state=state)

    def test_stale_draft_reuses_only_current_fingerprints_and_preserves_owner_edits(self):
        enqueue(
            self.business,
            channel="draft",
            targets=("nl",),
            target_scope=("nl",),
            field_scope=['["business","type"]'],
            charge_credits=False,
        )
        state = BusinessTranslation.objects.get(pk=self.job.pk).state
        draft = state["channels"]["draft"]
        cells = draft["targets"]["nl"]
        self.assertEqual(draft["hash"], extract_source(self.current, "en")["hash"])
        self.assertEqual(cells['["business","type"]']["value"], "Meubelherstellingen")
        self.assertEqual(cells['["business","type"]']["status"], "generated")
        self.assertEqual(cells['["about","body"]']["value"], "Handmatig nagekeken")
        self.assertEqual(cells['["about","body"]']["status"], "owner-edited")
        self.assertEqual(cells['["about","body"]']["source"], digest("Careful repairs for local homes."))

    @override_settings(STAGING_NOINDEX=True, MICROSITE_TRANSLATION_WORKER_ENABLED=True)
    def test_single_oversized_field_is_not_sent_to_provider(self):
        source = {
            "name": "Long Field Fixture",
            "source_content_language": "en",
            "business_type": "Furniture repair",
            "description": "x" * 6001,
        }
        business = Business.objects.create(
            name=source["name"],
            country=self.business.country,
            tier="claimed",
            premium_sidebar={"_claimed_listing": {
                "draft": source,
                "published": source,
                "site_languages": {"primary": "en", "enabled": ["en", "nl"]},
            }},
        )
        key = '["about","body"]'
        enqueue(business, channel="draft", targets=("nl",), target_scope=("nl",),
                field_scope=[key], charge_credits=False)
        with (
            patch("listings.services.translation_provider_budget.platform_budget", side_effect=lambda: nullcontext()),
            patch("listings.services.business_translation.generate_website_translation") as provider,
        ):
            processed = process_one(business.pk, v1_only=True)
        provider.assert_not_called()
        row = BusinessTranslation.objects.get(business=business).state["channels"]["draft"]
        job = BusinessTranslation.objects.get(business=business)
        self.assertTrue(processed, f"job={job.status} channels={list(job.state.get('channels', {}))} row={row.get('status')}")
        self.assertEqual(row["targets"]["nl"][key]["status"], "failed")
        self.assertEqual(row["target_errors"]["nl"], "TranslationFieldTooLong")


class StructuredTranslationResponseTests(SimpleTestCase):
    @override_settings(OPENAI_API_KEY="synthetic-test-key")
    @patch("listings.services.ai_suggestions._get_api_config", return_value=("synthetic", "https://example.invalid", "gpt-4o-mini"))
    @patch("listings.services.ai_suggestions._request_completion")
    def test_batch_uses_strict_stable_key_schema_and_exact_response_validation(self, request_mock, _):
        fields = {'["about","body"]': "Description", '["business","type"]': "Repairs"}
        request_mock.return_value = ({}, json.dumps({"translations": {
            'field_0001': "Omschrijving",
            'field_0002': "Herstellingen",
        }}))
        result = generate_website_translation({
            "source_language": "en", "language": "nl", "business_name": "Batch Fixture", "fields": fields,
        })
        self.assertEqual(set(result), set(fields))
        payload = request_mock.call_args.args[2]
        response_format = payload["response_format"]
        self.assertEqual(response_format["type"], "json_schema")
        schema = response_format["json_schema"]["schema"]
        translations_schema = schema["properties"]["translations"]
        self.assertEqual(translations_schema["required"], ["field_0001", "field_0002"])
        self.assertEqual(set(translations_schema["properties"]), {"field_0001", "field_0002"})
        self.assertTrue(all(key.startswith("field_") for key in translations_schema["properties"]))
        self.assertFalse(translations_schema["additionalProperties"])
        self.assertEqual(result, {
            '["about","body"]': "Omschrijving",
            '["business","type"]': "Herstellingen",
        })
        provider_text = payload["messages"][1]["content"]
        self.assertNotIn('["about","body"]', provider_text)
        self.assertNotIn('["business","type"]', provider_text)
        self.assertIn('"field_0001"', provider_text)
        request_mock.return_value = ({}, json.dumps({"translations": {
            'field_0001': "Omschrijving",
            'field_0002': "Herstellingen",
        }}))
        generate_website_translation({
            "source_language": "en", "language": "nl", "business_name": "Batch Fixture",
            "fields": dict(reversed(list(fields.items()))),
        })
        reversed_schema = request_mock.call_args.args[2]["response_format"]["json_schema"]["schema"]
        self.assertEqual(
            reversed_schema["properties"]["translations"]["required"],
            translations_schema["required"],
        )

    @override_settings(OPENAI_API_KEY="synthetic-test-key")
    @patch("listings.services.ai_suggestions._get_api_config", return_value=("synthetic", "https://example.invalid", "gpt-4o-mini"))
    @patch("listings.services.ai_suggestions._request_completion")
    def test_missing_and_unexpected_temporary_identifiers_are_rejected(self, request_mock, _):
        context = {"language": "nl", "fields": {'["business","type"]': "Repairs"}}
        for response in (
            {"translations": {}},
            {"translations": {"wrong": "Herstellingen"}},
        ):
            request_mock.return_value = ({}, json.dumps(response))
            with self.subTest(response=response), self.assertRaisesMessage(
                RuntimeError, "Incomplete or invalid translation fields."
            ):
                generate_website_translation(context)

    @override_settings(OPENAI_API_KEY="synthetic-test-key")
    @patch("listings.services.ai_suggestions._get_api_config", return_value=("synthetic", "https://example.invalid", "gpt-4o-mini"))
    @patch("listings.services.ai_suggestions._request_completion")
    def test_duplicate_temporary_identifier_is_rejected(self, request_mock, _):
        context = {"language": "nl", "fields": {'["business","type"]': "Repairs"}}
        request_mock.return_value = ({}, '{"translations":{"field_0001":"one","field_0001":"two"}}')
        with self.assertRaisesMessage(RuntimeError, "Invalid translation response."):
            generate_website_translation(context)

    @override_settings(OPENAI_API_KEY="synthetic-test-key")
    @patch("listings.services.ai_suggestions._get_api_config", return_value=("synthetic", "https://example.invalid", "gpt-4o-mini"))
    @patch("listings.services.ai_suggestions._request_completion")
    def test_partial_or_invalid_batch_response_is_rejected(self, request_mock, _):
        fields = {'["about","body"]': "Description", '["business","type"]': "Repairs"}
        request_mock.return_value = ({}, json.dumps({"translations": {'["about","body"]': "Omschrijving"}}))
        with self.assertRaisesMessage(RuntimeError, "Incomplete or invalid translation fields"):
            generate_website_translation({
                "source_language": "en", "language": "nl", "business_name": "Batch Fixture", "fields": fields,
            })
