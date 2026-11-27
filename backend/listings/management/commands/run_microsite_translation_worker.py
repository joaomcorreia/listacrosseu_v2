import signal
import time
from threading import Event

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from listings.models import BusinessTranslation
from listings.services.ai_suggestions import suggestions_are_available
from listings.services.business_translation import PUBLIC_TARGETS, _next_worker_candidate, process_one
from listings.services.translation_provider_budget import BudgetError, platform_budget_status


class Command(BaseCommand):
    help = "Run a bounded, opt-in worker for authorized MicroSite translation jobs."

    def add_arguments(self, parser):
        parser.add_argument("--max-jobs", type=int, default=10)
        parser.add_argument("--max-runtime-seconds", type=int, default=900)
        parser.add_argument("--poll-seconds", type=float, default=2)
        parser.add_argument("--idle-timeout-seconds", type=int, default=30)
        parser.add_argument("--business-id", type=int)
        parser.add_argument("--target-language", choices=PUBLIC_TARGETS)
        parser.add_argument("--channel", choices=("draft", "published"))
        parser.add_argument(
            "--continuous", action="store_true",
            help="Keep polling after bounded cycles; service managers can stop the worker with SIGTERM.",
        )

    def handle(self, *args, **options):
        max_jobs = options["max_jobs"]
        max_runtime = options["max_runtime_seconds"]
        poll_seconds = options["poll_seconds"]
        idle_timeout = options["idle_timeout_seconds"]
        if not 1 <= max_jobs <= 100:
            raise CommandError("--max-jobs must be between 1 and 100.")
        if not 1 <= max_runtime <= 3600:
            raise CommandError("--max-runtime-seconds must be between 1 and 3600.")
        if not 0.25 <= poll_seconds <= 30:
            raise CommandError("--poll-seconds must be between 0.25 and 30.")
        if not 1 <= idle_timeout <= 300:
            raise CommandError("--idle-timeout-seconds must be between 1 and 300.")
        scoped = any(options[key] is not None for key in ("business_id", "target_language", "channel"))
        if scoped and (options["business_id"] is None or options["target_language"] is None):
            raise CommandError("A scoped worker requires both --business-id and --target-language.")
        if options["business_id"] is not None and options["business_id"] < 1:
            raise CommandError("--business-id must be positive.")
        if not getattr(settings, "MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED", False):
            raise CommandError("Automatic translation processing is disabled for this process.")
        if settings.STAGING_NOINDEX is not True and not getattr(
            settings, "MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED", False
        ):
            raise CommandError("Production translation processing requires explicit production authorization.")
        if not (settings.MICROSITE_TRANSLATION_GENERATION_ENABLED
                and settings.MICROSITE_TRANSLATION_WORKER_ENABLED):
            raise CommandError("Enable generation and the worker for this process before starting it.")
        if not suggestions_are_available():
            raise CommandError("The translation provider is not configured and enabled for this process.")

        stop_requested = Event()
        old_handlers = {}
        for signum in (signal.SIGTERM, signal.SIGINT):
            old_handlers[signum] = signal.getsignal(signum)
            signal.signal(signum, lambda *_args: stop_requested.set())
        try:
            self._run_worker(
                max_jobs=max_jobs, max_runtime=max_runtime, poll_seconds=poll_seconds,
                idle_timeout=idle_timeout, continuous=options["continuous"],
                business_id=options["business_id"], target_language=options["target_language"],
                channel_filter=options["channel"],
                stop_requested=stop_requested,
            )
        except KeyboardInterrupt:
            stop_requested.set()
            self.stdout.write(self.style.SUCCESS("Bounded worker stopped on shutdown request."))
        finally:
            for signum, handler in old_handlers.items():
                signal.signal(signum, handler)

    def _run_worker(self, *, max_jobs, max_runtime, poll_seconds, idle_timeout,
                    continuous, stop_requested, business_id=None, target_language=None,
                    channel_filter=None):
        started = time.monotonic()
        last_work = started
        processed = 0
        total_processed = 0
        self.stdout.write("Bounded MicroSite translation worker started; provider values are not logged.")
        while not stop_requested.is_set():
            elapsed = time.monotonic() - started
            if processed >= max_jobs or elapsed >= max_runtime:
                if not continuous:
                    break
                processed = 0
                started = time.monotonic()
                last_work = started
                continue
            candidate = _next_worker_candidate(
                business_id, v1_only=True, target_language=target_language, channel_filter=channel_filter,
            )
            if candidate is None:
                now = time.monotonic()
                idle_remaining = idle_timeout - (now - last_work)
                runtime_remaining = max_runtime - (now - started)
                if continuous:
                    time.sleep(min(poll_seconds, runtime_remaining))
                    continue
                if idle_remaining <= 0 or runtime_remaining <= 0:
                    break
                time.sleep(min(poll_seconds, idle_remaining, runtime_remaining))
                continue

            try:
                environment = "staging" if settings.STAGING_NOINDEX is True else "production"
                budget = platform_budget_status(environment)
            except BudgetError as exc:
                raise CommandError(f"Translation budget is unavailable; worker stopped: {exc}") from exc
            if budget["blocked"] or budget["remaining_requests"] < 1:
                self.stdout.write(self.style.WARNING("Provider request budget exhausted; worker stopped."))
                if continuous:
                    time.sleep(min(60, max(poll_seconds, max_runtime - (time.monotonic() - started))))
                    continue
                break

            job_id = candidate["pk"]
            before = candidate["state"].get("channels", {})
            before_attempts = {
                channel: dict(row.get("attempts_by_language") or {})
                for channel, row in before.items()
            }
            worker_options = {"v1_only": True}
            if business_id is not None:
                worker_options.update(
                    business_id=business_id, target_language=target_language,
                    channel_filter=channel_filter,
                )
            worked = process_one(**worker_options)
            if not worked:
                time.sleep(poll_seconds)
                continue

            processed += 1
            total_processed += 1
            last_work = time.monotonic()
            current = BusinessTranslation.objects.only("state").get(pk=job_id).state
            after = current.get("channels", {})
            retry_delay = 0
            for channel, row in after.items():
                attempts = row.get("attempts_by_language") or {}
                previous = before_attempts.get(channel, {})
                failed_attempts = [count for language, count in attempts.items()
                                   if count > previous.get(language, 0)
                                   and row.get("target_errors", {}).get(language)]
                if failed_attempts:
                    retry_delay = min(5 * (2 ** (max(failed_attempts) - 1)), 60)
                    break
            if retry_delay and processed < max_jobs:
                time.sleep(min(retry_delay, max(0, max_runtime - (time.monotonic() - started))))

        self.stdout.write(self.style.SUCCESS(
            f"Bounded worker stopped after {total_processed} job batch(es)."
        ))
