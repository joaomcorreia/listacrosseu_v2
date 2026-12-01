"""Database serialization and private timing for registration recovery."""
import logging
import ipaddress
from contextlib import contextmanager
from functools import wraps
from contextvars import ContextVar
from time import perf_counter
from datetime import timedelta

from rest_framework.settings import api_settings
from rest_framework.throttling import BaseThrottle

from django.db import connections, transaction
from django.db.models import F
from django.utils import timezone
from django.utils.crypto import salted_hmac

from listings.models import RegistrationGuard

logger = logging.getLogger(__name__)
submission_started = ContextVar("submission_started", default=None)


class SharedDatabaseThrottle(BaseThrottle):
    """Cross-worker fixed-window throttle backed by the shared app database."""
    scope = ""
    limit = 1
    window_seconds = 3600

    def get_identifier(self, request):
        raise NotImplementedError

    def allow_request(self, request, view):
        identifier = self.get_identifier(request)
        if not identifier:
            return True
        key = salted_hmac(
            f"request-throttle:{self.scope}", str(identifier), algorithm="sha256",
        ).hexdigest()
        now = timezone.now()
        cutoff = now - timedelta(seconds=self.window_seconds)
        with transaction.atomic():
            if connections["default"].vendor == "sqlite":
                # Acquire SQLite's writer reservation before any read. Deferred
                # read-to-write upgrades can fail when independent workers race.
                RegistrationGuard.objects.filter(email_key=key).update(
                    resend_requested_at=F("resend_requested_at"),
                )
            if self.scope in {"claim_create_ip", "generated_contact_client"}:
                RegistrationGuard.objects.filter(
                    rate_window_started_at__lt=now - timedelta(days=1),
                ).delete()
            row, created = RegistrationGuard.objects.get_or_create(
                email_key=key,
                defaults={"rate_window_started_at": now, "rate_count": 1},
            )
            if created:
                self.wait_seconds = self.window_seconds
                return True
            row = RegistrationGuard.objects.select_for_update().get(pk=key)
            if row.rate_window_started_at is None or row.rate_window_started_at <= cutoff:
                row.rate_window_started_at = now
                row.rate_count = 1
                row.save(update_fields=["rate_window_started_at", "rate_count"])
                self.wait_seconds = self.window_seconds
                return True
            elapsed = (now - row.rate_window_started_at).total_seconds()
            self.wait_seconds = max(1, self.window_seconds - elapsed)
            if row.rate_count >= self.limit:
                return False
            row.rate_count += 1
            row.save(update_fields=["rate_count"])
            return True

    def wait(self):
        return getattr(self, "wait_seconds", self.window_seconds)


class RequestIPThrottle(SharedDatabaseThrottle):
    def get_identifier(self, request):
        remote = request.META.get("REMOTE_ADDR", "")
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        proxy_count = api_settings.NUM_PROXIES or 0
        if proxy_count and forwarded:
            addresses = [item.strip() for item in forwarded.split(",") if item.strip()]
            if len(addresses) >= proxy_count:
                candidate = addresses[-proxy_count]
                try:
                    return str(ipaddress.ip_address(candidate))
                except ValueError:
                    pass
        try:
            return str(ipaddress.ip_address(remote))
        except ValueError:
            return remote or "unknown-client"


class GeneratedWebsiteContactClientThrottle(RequestIPThrottle):
    """Limit one client across all generated-website contact destinations."""
    scope = "generated_contact_client"
    limit = 10
    window_seconds = 3600


class GeneratedWebsiteContactDestinationThrottle(SharedDatabaseThrottle):
    """Limit total mail sent to one configured recipient across all clients."""
    scope = "generated_contact_destination"
    limit = 30
    window_seconds = 3600

    def get_identifier(self, request):
        return getattr(request, "generated_contact_destination", "")


class GeneratedWebsiteContactPairThrottle(RequestIPThrottle):
    """Limit repeated contact from one client to the same recipient."""
    scope = "generated_contact_pair"
    limit = 3
    window_seconds = 15 * 60

    def get_identifier(self, request):
        client = super().get_identifier(request)
        destination = getattr(request, "generated_contact_destination", "")
        return f"{client}\0{destination}"


def allow_generated_website_contact(request, destination):
    """Reserve all shared contact budgets before attempting email delivery."""
    request.generated_contact_destination = str(destination or "").strip().casefold()
    for throttle_class in (
        GeneratedWebsiteContactClientThrottle,
        GeneratedWebsiteContactDestinationThrottle,
        GeneratedWebsiteContactPairThrottle,
    ):
        if not throttle_class().allow_request(request, None):
            return False
    return True


class VerificationResendThrottle(RequestIPThrottle):
    scope = "verification_resend"
    limit = 10


class ClaimCreationIPThrottle(RequestIPThrottle):
    scope = "claim_create_ip"
    limit = 12


class ClaimCreationAccountThrottle(SharedDatabaseThrottle):
    scope = "claim_create_account"
    limit = 5

    def get_identifier(self, request):
        if not request.user or not request.user.is_authenticated:
            return None
        return f"user:{request.user.pk}"


@contextmanager
def registration_lock(email):
    key = salted_hmac("registration", str(email).strip().lower(), algorithm="sha256").hexdigest()
    with transaction.atomic():
        # A write must precede reads on SQLite. Even a zero-row UPDATE takes
        # the writer reservation, avoiding a read-to-write upgrade race.
        RegistrationGuard.objects.filter(email_key=key).update(resend_requested_at=F("resend_requested_at"))
        RegistrationGuard.objects.get_or_create(email_key=key)
        guard = RegistrationGuard.objects.select_for_update().get(pk=key)
        yield guard


def event(name, **fields):
    # Callers pass database IDs and durations only, never addresses or tokens.
    logger.info("verification_funnel event=%s at=%s %s", name, timezone.now().isoformat(),
                " ".join(f"{key}={value}" for key, value in fields.items()))


def serialized_registration(method):
    @wraps(method)
    def wrapped(self, request, *args, **kwargs):
        started = submission_started.set(perf_counter())
        event("registration_submitted")
        email = (request.user.email if request.user.is_authenticated else
                 request.data.get("email") or request.data.get("contact_email") or "")
        try:
            with registration_lock(email):
                response = method(self, request, *args, **kwargs)
            return response
        finally:
            submission_started.reset(started)
    return wrapped


def serialized_claim(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        email = request.user.email if request.user.is_authenticated else request.data.get("email", "")
        with registration_lock(email):
            return view(request, *args, **kwargs)
    return wrapped
