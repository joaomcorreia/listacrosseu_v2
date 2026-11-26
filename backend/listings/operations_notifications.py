"""Idempotent, best-effort Operations email notifications."""
import logging

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from listings.email_delivery import email_url, notify_after_commit, send_mail
from listings.models import BusinessPublicationSettings, OperationsNotificationDelivery

logger = logging.getLogger(__name__)

EVENT_SETTING = {
    "account_registration": "notify_new_account",
    "business_submission": "notify_business_submission",
    "suspicious_registration": "notify_suspicious_registration",
}


def queue_operations_notification(event_type, idempotency_key, *, claim=None, user=None, reason=""):
    """Reserve one notification and send after commit; never break registration."""
    setting_field = EVENT_SETTING.get(event_type)
    if not setting_field:
        return
    try:
        with transaction.atomic():
            publication_settings = BusinessPublicationSettings.objects.filter(pk=1).first()
            if (
                not publication_settings
                or not getattr(publication_settings, setting_field)
                or not publication_settings.admin_recipient
            ):
                return
            delivery, created = OperationsNotificationDelivery.objects.get_or_create(
                idempotency_key=idempotency_key,
                defaults={
                    "event_type": event_type,
                    "recipient": publication_settings.admin_recipient,
                    "claim": claim,
                    "user": user,
                    "status": "queued",
                },
            )
        if created:
            notify_after_commit(
                lambda _record: _deliver(delivery.pk, reason=reason),
                delivery,
            )
    except Exception as exc:
        # Notification setup is strictly best-effort and cannot abort signup.
        logger.error(
            "Operations notification reservation failed event=%s error_type=%s",
            event_type,
            type(exc).__name__,
        )


def _message(delivery, reason):
    if delivery.claim_id:
        claim = delivery.claim
        path = f"/en/admin/operations/business-approvals/?claim={claim.pk}"
        subject = f"ListAcrossEU: {delivery.get_event_type_display()} #{claim.listing_id or claim.pk}"
        lines = [
            f"Event: {delivery.get_event_type_display()}",
            f"Business: {claim.business_name} (ID {claim.listing_id or 'unlinked'})",
            f"Claim record: {claim.pk}",
        ]
        if reason:
            lines.append(f"Review signal: {reason}")
    else:
        user_id = delivery.user_id or "unavailable"
        path = f"/en/admin/operations/business-approvals/?user_id={user_id}"
        subject = f"ListAcrossEU: New account registration #{user_id}"
        lines = ["Event: New account registration", f"User record ID: {user_id}"]
    lines.extend(["", f"Open the private Operations record: {email_url(path)}"])
    return subject, "\n".join(lines)


def _deliver(delivery_id, *, reason=""):
    # A conditional update is an at-most-once send lease across workers.
    won_lease = OperationsNotificationDelivery.objects.filter(
        pk=delivery_id,
        status="queued",
    ).update(status="sending")
    if not won_lease:
        return
    delivery = OperationsNotificationDelivery.objects.select_related("claim", "user").get(pk=delivery_id)
    try:
        subject, body = _message(delivery, reason)
        send_mail(
            subject,
            body,
            settings.ACCOUNT_FROM_EMAIL,
            [delivery.recipient],
            fail_silently=False,
        )
    except Exception as exc:
        OperationsNotificationDelivery.objects.filter(pk=delivery_id, status="sending").update(
            status="failed",
            error_type=type(exc).__name__,
        )
        logger.error(
            "Operations notification delivery failed id=%s error_type=%s",
            delivery_id,
            type(exc).__name__,
        )
        return
    OperationsNotificationDelivery.objects.filter(pk=delivery_id, status="sending").update(
        status="sent",
        sent_at=timezone.now(),
    )
