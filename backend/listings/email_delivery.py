"""Small shared delivery boundary for existing transactional email flows."""
import logging
from time import perf_counter
from email.utils import formataddr, parseaddr
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMessage
from django.db import transaction

logger = logging.getLogger(__name__)


class EmailCooldown(Exception):
    """A recent usable link is already available in the recipient's inbox."""


def email_url(path):
    # Use explicit environment configuration, never request Host or the first
    # ALLOWED_HOSTS entry (which can be an IP or a different environment).
    base = (settings.FRONTEND_SITE_URL or settings.PUBLIC_SITE_URL or "").rstrip("/")
    parsed = urlsplit(base)
    if (parsed.scheme not in {"http", "https"} or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path not in {"", "/"}
            or (not settings.DEBUG and (parsed.scheme != "https"
                or parsed.hostname in {"localhost", "127.0.0.1", "::1"}))):
        raise ImproperlyConfigured("Configure NEXT_PUBLIC_SITE_URL as this environment's frontend origin before sending email.")
    if not path.startswith("/") or path.startswith("//"):
        raise ValueError("Email links must use a local absolute path")
    return base + path


def send_mail(subject, message, from_email, recipient_list, fail_silently=False):
    """Preserve the configured provider/sender; add brand and optional Reply-To."""
    name, address = parseaddr(from_email)
    sender = formataddr((name or "ListAcross EU", address))
    reply_to = getattr(settings, "TRANSACTIONAL_REPLY_TO_EMAIL", "")
    outgoing = EmailMessage(subject, message, sender, recipient_list,
                            reply_to=[reply_to] if reply_to else None)
    started = perf_counter()
    sent = outgoing.send(fail_silently=fail_silently)
    if not sent and not fail_silently:
        raise RuntimeError("Email backend did not accept the message")
    from listings.verification_funnel import event
    provider_status = getattr(outgoing, "anymail_status", None)
    event("email_api_returned", accepted=bool(sent), api_ms=round((perf_counter()-started)*1000),
          provider_message_id=getattr(provider_status, "message_id", None))
    return sent


def notify_after_commit(callback, record, on_failure=None):
    """A notification failure must not undo a committed listing/admin decision."""
    def deliver():
        try:
            callback(record)
        except Exception as exc:
            # Provider exception strings can include addresses, tokens or secrets.
            logger.error("Email notification failed flow=%s record_id=%s error_type=%s",
                         callback.__name__, record.pk, type(exc).__name__)
            if on_failure:
                on_failure()
    transaction.on_commit(deliver)
