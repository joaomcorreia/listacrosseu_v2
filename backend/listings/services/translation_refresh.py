"""Registration-anniversary allowance and idempotent refresh ledger helpers."""
import calendar
from datetime import date
from threading import Lock, RLock

from django.db import IntegrityError, transaction
from django.utils import timezone

from listings.models import BusinessTranslationRefresh

MONTHLY_REFRESH_LIMIT = 5
_REFRESH_LOCKS = {}
_REFRESH_LOCKS_GUARD = Lock()


class RefreshQuotaExceeded(Exception):
    pass


def refresh_request_lock(business_id):
    """Serialize same-process SQLite refresh writers before they open transactions."""
    with _REFRESH_LOCKS_GUARD:
        return _REFRESH_LOCKS.setdefault(business_id, RLock())


def registration_period_start(registered_at, today=None):
    """Return the current monthly anniversary, clamping short months to month end."""
    registered = timezone.localtime(registered_at).date() if timezone.is_aware(registered_at) else registered_at.date()
    today = today or timezone.localdate()

    def anniversary(year, month):
        return date(year, month, min(registered.day, calendar.monthrange(year, month)[1]))

    current = anniversary(today.year, today.month)
    if today >= current:
        return current
    previous_month = 12 if today.month == 1 else today.month - 1
    previous_year = today.year - 1 if today.month == 1 else today.year
    return anniversary(previous_year, previous_month)


def refresh_usage(business, registered_at, today=None):
    period = registration_period_start(registered_at, today)
    registered = timezone.localtime(registered_at).date() if timezone.is_aware(registered_at) else registered_at.date()
    next_month = 1 if period.month == 12 else period.month + 1
    next_year = period.year + 1 if period.month == 12 else period.year
    next_renewal = date(next_year, next_month, min(
        registered.day, calendar.monthrange(next_year, next_month)[1],
    ))
    used = BusinessTranslationRefresh.objects.filter(business=business, period_start=period).count()
    return {
        'period_start': period.isoformat(),
        'next_renewal': next_renewal.isoformat(),
        'used': used,
        'limit': MONTHLY_REFRESH_LIMIT,
        'remaining': max(0, MONTHLY_REFRESH_LIMIT - used),
    }


def reserve_refresh(business, operation_key, registered_at, today=None):
    """Atomically reserve one of five unique slots; repeated operation IDs are free."""
    period = registration_period_start(registered_at, today)
    with refresh_request_lock(business.pk):
        existing = BusinessTranslationRefresh.objects.filter(
            business=business, operation_key=operation_key,
        ).first()
        if existing:
            return existing, False

        occupied = set(BusinessTranslationRefresh.objects.filter(
            business=business, period_start=period,
        ).values_list('quota_slot', flat=True))
        for slot in range(1, MONTHLY_REFRESH_LIMIT + 1):
            if slot in occupied:
                continue
            try:
                with transaction.atomic():
                    row = BusinessTranslationRefresh.objects.create(
                        business=business,
                        period_start=period,
                        operation_key=operation_key,
                        quota_slot=slot,
                    )
                return row, True
            except IntegrityError:
                # The operation may have won a concurrent insert, or another
                # request may have claimed this period slot. Re-read both facts.
                existing = BusinessTranslationRefresh.objects.filter(
                    business=business, operation_key=operation_key,
                ).first()
                if existing:
                    return existing, False
        raise RefreshQuotaExceeded


def release_refresh(business, operation_key):
    """Return an allowance when its queued operation produced no accepted text."""
    with refresh_request_lock(business.pk):
        deleted, _ = BusinessTranslationRefresh.objects.filter(
            business=business, operation_key=operation_key,
        ).delete()
    return deleted > 0
