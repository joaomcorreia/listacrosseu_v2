from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from listings.models import Business, BusinessTranslation, Country


FIELD_KEY = '["about","body"]'


class ScopedTranslationWorkerCommandTests(TestCase):
    def setUp(self):
        country = Country.objects.create(name="Belgium")
        self.business = Business.objects.create(name="Cathedral Steel", country=country)
        self.job = BusinessTranslation.objects.create(
            business=self.business,
            status="pending",
            state={
                "channels": {
                    "draft": {
                        "status": "pending",
                        "source_language": "en",
                        "active_targets": ["nl"],
                        "active_field_scope": [FIELD_KEY],
                        "targets": {"nl": {FIELD_KEY: {"status": "missing"}}},
                    }
                }
            },
        )

    def _options(self, **extra):
        options = {
            "business_id": self.business.pk,
            "confirm_business_name": "Cathedral Steel",
            "target_language": "nl",
            "field_key": FIELD_KEY,
        }
        options.update(extra)
        return options

    @patch("listings.management.commands.run_scoped_translation_worker.process_one")
    def test_default_is_read_only_preview(self, process_one_mock):
        output = StringIO()
        call_command("run_scoped_translation_worker", stdout=output, **self._options())
        process_one_mock.assert_not_called()
        self.assertIn("Preview only", output.getvalue())

    def test_exact_business_and_single_field_scope_are_required(self):
        with self.assertRaisesMessage(CommandError, "does not match exactly"):
            call_command(
                "run_scoped_translation_worker",
                **self._options(confirm_business_name="Another business"),
            )
        state = self.job.state
        state["channels"]["draft"]["active_field_scope"] = [FIELD_KEY, '["about","title"]']
        self.job.state = state
        self.job.save(update_fields=["state"])
        with self.assertRaisesMessage(CommandError, "exactly the selected field"):
            call_command("run_scoped_translation_worker", **self._options())

    @override_settings(
        STAGING_NOINDEX=True,
        MICROSITE_TRANSLATION_WORKER_ENABLED=True,
    )
    @patch(
        "listings.management.commands.run_scoped_translation_worker.platform_budget_status",
        return_value={"blocked": False, "remaining_requests": 1},
    )
    @patch("listings.management.commands.run_scoped_translation_worker.suggestions_are_available", return_value=True)
    @patch("listings.management.commands.run_scoped_translation_worker.process_one", return_value=False)
    def test_execute_calls_only_the_selected_business(self, process_one_mock, *_):
        output = StringIO()
        call_command(
            "run_scoped_translation_worker",
            execute=True,
            max_jobs=1,
            stdout=output,
            **self._options(),
        )
        process_one_mock.assert_called_once_with(business_id=self.business.pk, v1_only=True)
        self.assertIn("Processed 0", output.getvalue())

    @override_settings(STAGING_NOINDEX=False, MICROSITE_TRANSLATION_WORKER_ENABLED=True)
    def test_execution_refuses_non_staging_environment(self):
        with self.assertRaisesMessage(CommandError, "STAGING_NOINDEX"):
            call_command("run_scoped_translation_worker", execute=True, **self._options())

    @override_settings(STAGING_NOINDEX=True, MICROSITE_TRANSLATION_WORKER_ENABLED=True)
    @patch("listings.management.commands.run_scoped_translation_worker.process_one")
    @patch("listings.management.commands.run_scoped_translation_worker.suggestions_are_available", return_value=False)
    def test_execution_refuses_missing_provider_credentials(self, _, process_one_mock):
        with self.assertRaisesMessage(CommandError, "provider is not configured"):
            call_command("run_scoped_translation_worker", execute=True, **self._options())
        process_one_mock.assert_not_called()

    @override_settings(STAGING_NOINDEX=True, MICROSITE_TRANSLATION_WORKER_ENABLED=True)
    @patch("listings.management.commands.run_scoped_translation_worker.process_one")
    @patch(
        "listings.management.commands.run_scoped_translation_worker.platform_budget_status",
        return_value={"blocked": False, "remaining_requests": 0},
    )
    @patch("listings.management.commands.run_scoped_translation_worker.suggestions_are_available", return_value=True)
    def test_execution_refuses_exhausted_budget(self, *mocks):
        with self.assertRaisesMessage(CommandError, "budget cannot cover"):
            call_command("run_scoped_translation_worker", execute=True, **self._options())
        mocks[-1].assert_not_called()

    def test_worker_invocation_limit_is_bounded(self):
        with self.assertRaisesMessage(CommandError, "between 1 and 3"):
            call_command("run_scoped_translation_worker", max_jobs=4, **self._options())

    @override_settings(
        STAGING_NOINDEX=True,
        MICROSITE_TRANSLATION_WORKER_ENABLED=True,
    )
    @patch(
        "listings.management.commands.run_scoped_translation_worker.platform_budget_status",
        return_value={"blocked": False, "remaining_requests": 1},
    )
    @patch("listings.management.commands.run_scoped_translation_worker.suggestions_are_available", return_value=True)
    @patch("listings.management.commands.run_scoped_translation_worker.process_one", return_value=True)
    def test_one_invocation_accepts_exact_multi_field_scope_and_calls_worker_once(self, process_one_mock, *_):
        second_key = '["about","title"]'
        row = self.job.state["channels"]["draft"]
        row["active_field_scope"] = [FIELD_KEY, second_key]
        row["targets"]["nl"][second_key] = {"status": "stale"}
        self.job.state = {"channels": {"draft": row}}
        self.job.save(update_fields=["state"])
        options = self._options()
        options.pop("field_key")
        options["field_keys"] = [FIELD_KEY, second_key]

        call_command("run_scoped_translation_worker", execute=True, max_jobs=1, **options)

        process_one_mock.assert_called_once_with(business_id=self.business.pk, v1_only=True)
