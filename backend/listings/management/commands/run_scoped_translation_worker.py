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
        field_scope = parser.add_mutually_exclusive_group(required=True)
        field_scope.add_argument("--field-key")
        field_scope.add_argument("--field-keys", nargs="+")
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
        field_keys = options["field_keys"] or [options["field_key"]]
        field_keys = [key.strip() for key in field_keys]
        max_jobs = options["max_jobs"]

        if business_id < 1:
            raise CommandError("Choose a positive business ID.")
        if not language:
            raise CommandError("Choose a supported target language.")
        if (not field_keys or len(field_keys) > 100 or any(not key for key in field_keys)
                or len(set(field_keys)) != len(field_keys)):
            raise CommandError("Choose between 1 and 100 unique canonical translation field keys.")
        if max_jobs != 1:
            raise CommandError("--max-jobs must be between 1 and 3, and a scoped invocation must use exactly 1.")

        try:
            business = Business.objects.only("pk", "name").get(pk=business_id)
        except Business.DoesNotExist as exc:
            raise CommandError("The selected business does not exist in this database.") from exc
        if business.name != expected_name:
            raise CommandError("Business name confirmation does not match exactly.")

        job, row = self._scoped_job(business_id, language, field_keys)
        self.stdout.write(
            f"Scoped translation job: business_id={business.pk} name={business.name!r} "
            f"channel=draft language={language} field_count={len(field_keys)} status={job.status}."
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

        processed = int(process_one(business_id=business_id, v1_only=True))

        self.stdout.write(self.style.SUCCESS(f"Processed {processed} scoped worker job(s)."))

    def _scoped_job(self, business_id, language, field_keys):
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
        self._validate_scope(row, language, field_keys)
        return job, row

    def _validate_scope(self, row, language, field_keys):
        if row.get("active_targets") != [language]:
            raise CommandError("The pending job must target exactly the selected language.")
        active_scope = row.get("active_field_scope")
        if (not isinstance(active_scope, list) or len(active_scope) != len(field_keys)
                or set(active_scope) != set(field_keys)):
            raise CommandError("The pending job must target exactly the selected field set.")
        cells = (row.get("targets") or {}).get(language) or {}
        if any((cells.get(key) or {}).get("status") not in ("missing", "stale")
               for key in field_keys):
            raise CommandError("Every selected field must be awaiting generation.")
