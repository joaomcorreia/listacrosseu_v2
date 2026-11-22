"""Database serialization and private timing for registration recovery."""
import logging
from contextlib import contextmanager
from functools import wraps
from contextvars import ContextVar
from time import perf_counter
from rest_framework.throttling import SimpleRateThrottle

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.utils.crypto import salted_hmac

from listings.models import RegistrationGuard

logger = logging.getLogger(__name__)
submission_started = ContextVar("submission_started", default=None)


class VerificationResendThrottle(SimpleRateThrottle):
    scope = "verification_resend"
    rate = "10/hour"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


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
