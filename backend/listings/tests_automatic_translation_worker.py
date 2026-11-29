from copy import deepcopy
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.test import TestCase, override_settings

from listings.models import Business, BusinessTranslation, Country
from listings.services.business_translation import _next_worker_candidate, process_one


class AutomaticTranslationWorkerTests(TestCase):
    def setUp(self):
        self.business = Business.objects.create(
            name="Worker fixture", country=Country.objects.create(name="Worker country")
        )
        self.state = {
            "channels": {
                "draft": {
                    "status": "pending",
                    "active_targets": ["pt"],
                    "active_field_scope": ['["about","body"]'],
                    "attempts_by_language": {},
                    "target_errors": {},
                }
            }
        }
        self.job = BusinessTranslation.objects.create(
            business=self.business, state=deepcopy(self.state), status="pending"
        )

    def _run_settings(self):
        return override_settings(
            MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True,
            MICROSITE_TRANSLATION_GENERATION_ENABLED=True,
            MICROSITE_TRANSLATION_WORKER_ENABLED=True,
            STAGING_NOINDEX=True,
        )

    @override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=False)
    @patch("listings.management.commands.run_microsite_translation_worker.process_one")
    def test_worker_is_disabled_by_default(self, process_one):
        with self.assertRaisesMessage(CommandError, "Automatic translation processing is disabled"):
            call_command("run_microsite_translation_worker", stdout=StringIO())
        process_one.assert_not_called()

    @patch("listings.management.commands.run_microsite_translation_worker.time.sleep")
    @patch("listings.management.commands.run_microsite_translation_worker.platform_budget_status")
    @patch("listings.management.commands.run_microsite_translation_worker.suggestions_are_available", return_value=True)
    @patch("listings.management.commands.run_microsite_translation_worker.process_one")
    def test_worker_obeys_batch_cap_and_applies_retry_backoff(
        self, process_one, _credential, budget, sleep
    ):
        budget.return_value = {"blocked": False, "remaining_requests": 2}

        def fail_once_per_batch(*, v1_only):
            self.assertTrue(v1_only)
            job = BusinessTranslation.objects.get(pk=self.job.pk)
            state = job.state
            row = state["channels"]["draft"]
            attempt = row.setdefault("attempts_by_language", {}).get("pt", 0) + 1
            row["attempts_by_language"]["pt"] = attempt
            row.setdefault("target_errors", {})["pt"] = "ProviderNetworkError"
            job.state = state
            job.save(update_fields=["state", "updated_at"])
            return True

        process_one.side_effect = fail_once_per_batch
        with self._run_settings():
            call_command(
                "run_microsite_translation_worker",
                max_jobs=2,
                max_runtime_seconds=10,
                poll_seconds=0.25,
                idle_timeout_seconds=1,
                stdout=StringIO(),
            )

        self.assertEqual(process_one.call_count, 2)
        sleep.assert_called_once_with(5)

    def test_batch_limit_is_hard_bounded(self):
        with self._run_settings(), patch(
            "listings.management.commands.run_microsite_translation_worker.suggestions_are_available",
            return_value=True,
        ), patch(
            "listings.management.commands.run_microsite_translation_worker.platform_budget_status",
            return_value={"blocked": False, "remaining_requests": 1},
        ), patch(
            "listings.management.commands.run_microsite_translation_worker.process_one",
            return_value=True,
        ) as process_one:
            call_command(
                "run_microsite_translation_worker",
                max_jobs=1,
                max_runtime_seconds=10,
                poll_seconds=0.25,
                idle_timeout_seconds=1,
                stdout=StringIO(),
            )
        process_one.assert_called_once_with(v1_only=True)

    def test_exhausted_provider_budget_stops_before_worker_call(self):
        with self._run_settings(), patch(
            "listings.management.commands.run_microsite_translation_worker.suggestions_are_available",
            return_value=True,
        ), patch(
            "listings.management.commands.run_microsite_translation_worker.platform_budget_status",
            return_value={"blocked": False, "remaining_requests": 0},
        ), patch(
            "listings.management.commands.run_microsite_translation_worker.process_one"
        ) as process_one:
            call_command(
                "run_microsite_translation_worker",
                max_jobs=1,
                max_runtime_seconds=10,
                poll_seconds=0.25,
                idle_timeout_seconds=1,
                stdout=StringIO(),
            )
        process_one.assert_not_called()

    @patch("listings.management.commands.run_microsite_translation_worker.time.sleep", side_effect=KeyboardInterrupt)
    @patch("listings.management.commands.run_microsite_translation_worker._next_worker_candidate", return_value=None)
    @patch("listings.management.commands.run_microsite_translation_worker.suggestions_are_available", return_value=True)
    def test_continuous_worker_stops_gracefully_on_shutdown(self, _credential, _candidate, sleep):
        output = StringIO()
        with self._run_settings():
            call_command(
                "run_microsite_translation_worker", continuous=True,
                max_jobs=1, max_runtime_seconds=10, poll_seconds=0.25,
                idle_timeout_seconds=1, stdout=output,
            )
        sleep.assert_called_once()
        self.assertIn("Bounded worker stopped on shutdown request.", output.getvalue())

    @patch("listings.management.commands.run_microsite_translation_worker.time.sleep", side_effect=KeyboardInterrupt)
    @patch("listings.management.commands.run_microsite_translation_worker.platform_budget_status")
    @patch("listings.management.commands.run_microsite_translation_worker._next_worker_candidate")
    @patch("listings.management.commands.run_microsite_translation_worker.suggestions_are_available", return_value=True)
    @patch("listings.management.commands.run_microsite_translation_worker.process_one")
    def test_continuous_worker_pauses_at_budget_limit_without_processing(
        self, process_one, _credential, candidate, budget, sleep
    ):
        candidate.return_value = {"pk": self.job.pk, "state": deepcopy(self.state)}
        budget.return_value = {"blocked": False, "remaining_requests": 0}
        with self._run_settings():
            call_command(
                "run_microsite_translation_worker", continuous=True,
                max_jobs=1, max_runtime_seconds=10, poll_seconds=0.25,
                idle_timeout_seconds=1, stdout=StringIO(),
            )
        process_one.assert_not_called()
        budget.assert_called_once_with("staging")
        sleep.assert_called_once()

    def test_service_template_uses_continuous_graceful_worker_without_a_listener(self):
        template = Path(__file__).resolve().parents[2] / "deploy" / "systemd" / "listacrosseu-translation-worker.service.example"
        content = template.read_text(encoding="utf-8")
        self.assertIn("manage.py run_microsite_translation_worker --continuous", content)
        self.assertIn("Restart=on-failure", content)
        self.assertIn("TimeoutStopSec=60s", content)
        self.assertNotIn("ListenStream=", content)

    def test_local_backend_launcher_does_not_enable_commercial_bypasses(self):
        launcher = Path(__file__).resolve().parents[1] / "run_local_backend.ps1"
        content = launcher.read_text(encoding="utf-8")
        self.assertNotIn('LISTACROSSEU_LOCAL_QA_RUNTIME', content)
        self.assertNotIn('LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL', content)
        self.assertNotIn('MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED', content)
        self.assertIn('$env:MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED = "0"', content)
        self.assertIn('$env:TRANSLATION_STAGING_MAX_REQUESTS = "2147483647"', content)
        self.assertNotIn('$env:TRANSLATION_STAGING_MAX_COST_USD', content)
        self.assertIn('"run_microsite_translation_worker", "--continuous"', content)
        self.assertIn("Start-Process -FilePath $python", content)
        self.assertIn("existingWorker", content)
        self.assertIn("An existing worker for this ListAcrossEU workspace is already running", content)
        self.assertIn("Stop-Process -Id $worker.Id", content)


    def test_scoped_candidate_ignores_other_language_until_requested_batch_is_queued(self):
        self.assertIsNone(_next_worker_candidate(
            self.business.pk, v1_only=True, target_language="es", channel_filter="draft",
        ))
        state = deepcopy(self.job.state)
        state["channels"]["draft"]["active_targets"] = ["es"]
        self.job.state = state
        self.job.save(update_fields=["state", "updated_at"])
        candidate = _next_worker_candidate(
            self.business.pk, v1_only=True, target_language="es", channel_filter="draft",
        )
        self.assertEqual(candidate["pk"], self.job.pk)

    def test_continuous_scoped_worker_waits_for_business_language_and_channel(self):
        with (
            self._run_settings(),
            patch("listings.management.commands.run_microsite_translation_worker.time.sleep",
                  side_effect=KeyboardInterrupt),
            patch("listings.management.commands.run_microsite_translation_worker._next_worker_candidate",
                  return_value=None) as candidate,
            patch("listings.management.commands.run_microsite_translation_worker.suggestions_are_available",
                  return_value=True),
        ):
            call_command(
                "run_microsite_translation_worker", continuous=True,
                business_id=self.business.pk, target_language="es", channel="draft",
                max_runtime_seconds=10, poll_seconds=0.25, stdout=StringIO(),
            )
        candidate.assert_called_once_with(
            self.business.pk, v1_only=True, target_language="es", channel_filter="draft",
        )

    @override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True)
    def test_scoped_worker_requires_both_business_and_language(self):
        with self.assertRaisesMessage(CommandError, "requires both --business-id and --target-language"):
            call_command("run_microsite_translation_worker", business_id=self.business.pk, stdout=StringIO())

    @override_settings(
        STAGING_NOINDEX=False,
        MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True,
        MICROSITE_TRANSLATION_GENERATION_ENABLED=True,
        MICROSITE_TRANSLATION_WORKER_ENABLED=True,
        MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED=False,
    )
    @patch("listings.management.commands.run_microsite_translation_worker.process_one")
    def test_production_worker_requires_its_separate_authorization(self, process_one):
        with self.assertRaisesMessage(CommandError, "explicit production authorization"):
            call_command("run_microsite_translation_worker", stdout=StringIO())
        process_one.assert_not_called()

    @override_settings(
        STAGING_NOINDEX=False,
        MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True,
        MICROSITE_TRANSLATION_GENERATION_ENABLED=True,
        MICROSITE_TRANSLATION_WORKER_ENABLED=True,
        MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED=True,
    )
    @patch("listings.management.commands.run_microsite_translation_worker.time.sleep")
    @patch("listings.management.commands.run_microsite_translation_worker.platform_budget_status")
    @patch("listings.management.commands.run_microsite_translation_worker.suggestions_are_available", return_value=True)
    @patch("listings.management.commands.run_microsite_translation_worker.process_one", return_value=True)
    def test_authorized_production_worker_uses_production_budget(
        self, process_one, _credential, budget, _sleep
    ):
        budget.return_value = {"blocked": False, "remaining_requests": 1}
        with patch(
            "listings.management.commands.run_microsite_translation_worker._next_worker_candidate",
            return_value={"pk": self.job.pk, "state": {"channels": {}}},
        ), patch.object(BusinessTranslation.objects, "only") as only_mock:
            only_mock.return_value.get.return_value.state = {"channels": {}}
            call_command(
                "run_microsite_translation_worker",
                max_jobs=1,
                max_runtime_seconds=10,
                poll_seconds=0.25,
                idle_timeout_seconds=1,
                stdout=StringIO(),
            )
        budget.assert_called_once_with("production")
        process_one.assert_called_once_with(v1_only=True)

    def test_production_budget_defaults_to_zero(self):
        from django.conf import settings
        self.assertEqual(settings.TRANSLATION_PLATFORM_BUDGETS["production"]["max_requests"], 0)
        self.assertEqual(settings.TRANSLATION_PLATFORM_BUDGETS["production"]["max_cost_usd"], "0.00")

    @override_settings(
        STAGING_NOINDEX=False,
        MICROSITE_TRANSLATION_WORKER_ENABLED=True,
        MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED=False,
    )
    def test_service_layer_fails_closed_without_production_authorization(self):
        self.assertFalse(process_one(business_id=self.business.pk, v1_only=True))
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, "pending")

