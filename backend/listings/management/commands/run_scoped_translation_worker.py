from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from listings.models import Business, BusinessTranslation
from listings.services.ai_suggestions import suggestions_are_available
from listings.services.business_translation import process_one
from listings.services.microsite_translation_locales import public_locale
from listings.services.translation_provider_budget import BudgetError, platform_budget_status


class Command(BaseCommand):
    help = "Preview or run a bounded translation worker for one explicitly scoped business field."

    def add_arguments(self, parser):
        parser.add_argument("--business-id", type=int, required=True)
        parser.add_argument("--confirm-business-name", required=True)
        parser.add_argument("--target-language", required=True)
        parser.add_argument("--field-key", required=True)
        parser.add_argument("--max-jobs", type=int, default=1)
        parser.add_argument(
            "--execute",
            action="store_true",
            help="Process the selected pending job. Without this flag the command is read-only.",
        )

    def handle(self, *args, **options):
        business_id = options["business_id"]
        expected_name = options["confirm_business_name"].strip()
        language = public_locale(options["target_language"])
        field_key = options["field_key"].strip()
        max_jobs = options["max_jobs"]

        if business_id < 1:
            raise CommandError("Choose a positive business ID.")
        if not language:
            raise CommandError("Choose a supported target language.")
        if not field_key:
            raise CommandError("Choose one canonical translation field key.")
        if not 1 <= max_jobs <= 3:
            raise CommandError("--max-jobs must be between 1 and 3.")

        try:
            business = Business.objects.only("pk", "name").get(pk=business_id)
        except Business.DoesNotExist as exc:
            raise CommandError("The selected business does not exist in this database.") from exc
        if business.name != expected_name:
            raise CommandError("Business name confirmation does not match exactly.")

        job, row = self._scoped_job(business_id, language, field_key)
        self.stdout.write(
            f"Scoped translation job: business_id={business.pk} name={business.name!r} "
            f"channel=draft language={language} field_key={field_key} status={job.status}."
        )
        if not options["execute"]:
            self.stdout.write(self.style.WARNING("Preview only; no database or provider action was performed."))
            return

        if settings.STAGING_NOINDEX is not True:
            raise CommandError("Execution requires STAGING_NOINDEX=True.")
        if not getattr(settings, "MICROSITE_TRANSLATION_WORKER_ENABLED", False):
            raise CommandError("Execution requires MICROSITE_TRANSLATION_WORKER_ENABLED=True for this process.")
        if not suggestions_are_available():
            raise CommandError("The translation provider is not configured and enabled for this process.")
        try:
            budget = platform_budget_status("staging")
        except BudgetError as exc:
            raise CommandError(f"Staging provider budget is unavailable: {exc}") from exc
        if budget["blocked"] or budget["remaining_requests"] < max_jobs:
            raise CommandError("The staging provider budget cannot cover the requested worker limit.")
        if row.get("status") != "pending":
            raise CommandError("The selected draft translation row is not pending.")

        processed = 0
        for _ in range(max_jobs):
            if not process_one(business_id=business_id, v1_only=True):
                break
            processed += 1
            refreshed = BusinessTranslation.objects.only("state", "status").get(pk=job.pk)
            draft = (refreshed.state.get("channels") or {}).get("draft") or {}
            if refreshed.status not in ("pending", "running") or draft.get("status") != "pending":
                break
            self._validate_scope(draft, language, field_key)

        self.stdout.write(self.style.SUCCESS(f"Processed {processed} scoped worker job(s)."))

    def _scoped_job(self, business_id, language, field_key):
        try:
            job = BusinessTranslation.objects.only("pk", "business_id", "state", "status").get(
                business_id=business_id
            )
        except BusinessTranslation.DoesNotExist as exc:
            raise CommandError("The selected business has no translation job.") from exc
        if job.status not in ("pending", "running"):
            raise CommandError("The selected business has no pending translation job.")
        channels = job.state.get("channels") or {}
        active_channels = [
            name
            for name, channel in channels.items()
            if channel.get("status") in ("pending", "running") and not channel.get("draft_only_deferred")
        ]
        if active_channels != ["draft"]:
            raise CommandError("The job must contain exactly one active draft channel.")
        row = channels["draft"]
        self._validate_scope(row, language, field_key)
        return job, row

    def _validate_scope(self, row, language, field_key):
        if row.get("active_targets") != [language]:
            raise CommandError("The pending job must target exactly the selected language.")
        if row.get("active_field_scope") != [field_key]:
            raise CommandError("The pending job must target exactly the selected field.")
        cell = ((row.get("targets") or {}).get(language) or {}).get(field_key) or {}
        if cell.get("status") not in ("missing", "stale"):
            raise CommandError("The selected field is not awaiting generation.")
