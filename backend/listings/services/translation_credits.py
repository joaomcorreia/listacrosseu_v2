"""Versioned MicroSite credit accounting; provider spend is guarded elsewhere."""
import calendar
from datetime import date
from math import ceil
from uuid import NAMESPACE_URL, uuid5

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone

from listings.models import (
    BusinessClaimRequest, BusinessTranslationCreditAccount,
    BusinessTranslationCreditReservation,
)
from .translation_refresh import registration_period_start

CREDIT_ALLOWANCE = 1000
CREDIT_POLICY_VERSION = 1
CHARACTERS_PER_CREDIT = 100


def credit_period(registered_at, today=None):
    """The owner's existing signup-anniversary month, clamped at month end."""
    period = registration_period_start(registered_at, today)
    anchor = timezone.localtime(registered_at).date() if timezone.is_aware(registered_at) else registered_at.date()
    month = period.month + 1
    year = period.year
    if month == 13:
        month, year = 1, year + 1
    renewal = date(year, month, min(anchor.day, calendar.monthrange(year, month)[1]))
    return period, renewal


def owner_signup_date(business):
    claim = (BusinessClaimRequest.objects.filter(listing=business, status='verified', owner__isnull=False)
             .select_related('owner').order_by('verified_at', 'pk').first())
    return claim.owner.date_joined if claim else None


def _account(business, registered_at, today=None):
    period, _ = credit_period(registered_at, today)
    try:
        account, _ = BusinessTranslationCreditAccount.objects.get_or_create(
            business=business, period_start=period, policy_version=CREDIT_POLICY_VERSION,
            defaults={'allowance': CREDIT_ALLOWANCE},
        )
    except IntegrityError:
        account = BusinessTranslationCreditAccount.objects.get(
            business=business, period_start=period, policy_version=CREDIT_POLICY_VERSION)
    if account.allowance != CREDIT_ALLOWANCE:
        raise ValueError('Translation credit policy changed during an active period.')
    return account, period


def balance(business, registered_at, today=None):
    """Read-only account balance and separate initial/incremental usage."""
    period, renewal = credit_period(registered_at, today)
    account = BusinessTranslationCreditAccount.objects.filter(
        business=business, period_start=period, policy_version=CREDIT_POLICY_VERSION).first()
    if not account:
        return {'policy_version': CREDIT_POLICY_VERSION, 'period_start': period.isoformat(),
                'next_renewal': renewal.isoformat(), 'allowance': CREDIT_ALLOWANCE,
                'available': CREDIT_ALLOWANCE, 'reserved': 0, 'consumed': 0,
                'initial_used': 0, 'incremental_used': 0}
    usage = account.reservations.filter(status='settled').values('usage_kind').annotate(total=Sum('settled_credits'))
    by_kind = {row['usage_kind']: row['total'] or 0 for row in usage}
    return {'policy_version': account.policy_version, 'period_start': period.isoformat(),
            'next_renewal': renewal.isoformat(), 'allowance': account.allowance,
            'available': max(0, account.allowance - account.consumed - account.reserved),
            'reserved': account.reserved, 'consumed': account.consumed,
            'initial_used': by_kind.get('initial', 0), 'incremental_used': by_kind.get('incremental', 0)}


def reservation_operation_key(business_id, source_hash, language):
    return uuid5(NAMESPACE_URL, f'listacrosseu:translation-credit:v{CREDIT_POLICY_VERSION}:{business_id}:{source_hash}:{language}')


@transaction.atomic
def reserve_job(business, *, registered_at, source_hash, target_language, source_values,
                usage_kind, operation_key=None, today=None):
    """Reserve ceil(sum(source characters)/100) atomically for one target job."""
    if not registered_at:
        raise ValueError('The verified owner signup date is required for translation credits.')
    text = [value for value in source_values if isinstance(value, str) and value.strip()]
    characters = sum(len(value) for value in text)
    if characters < 1:
        return None
    credits = ceil(characters / CHARACTERS_PER_CREDIT)
    account, _ = _account(business, registered_at, today)
    operation_key = operation_key or reservation_operation_key(business.pk, source_hash, target_language)
    existing = BusinessTranslationCreditReservation.objects.filter(
        business=business, account=account, operation_key=operation_key,
        target_language=target_language).first()
    if existing:
        if existing.status == 'released':
            changed = BusinessTranslationCreditAccount.objects.filter(
                pk=account.pk, reserved__lte=F('allowance') - F('consumed') - credits,
            ).update(reserved=F('reserved') + credits)
            if changed != 1:
                return None
            existing.status = 'reserved'
            existing.source_hash = source_hash
            existing.source_characters = characters
            existing.credits = credits
            existing.usage_kind = usage_kind
            existing.released_at = None
            existing.save(update_fields=['status', 'source_hash', 'source_characters', 'credits', 'usage_kind', 'released_at'])
        return existing
    changed = BusinessTranslationCreditAccount.objects.filter(
        pk=account.pk, reserved__lte=F('allowance') - F('consumed') - credits,
    ).update(reserved=F('reserved') + credits)
    if changed != 1:
        return None
    try:
        # The unique operation/target key is the final idempotency arbiter.
        # Keep the insert in a savepoint so a concurrent duplicate can be
        # recovered without poisoning the caller's transaction.
        with transaction.atomic():
            return BusinessTranslationCreditReservation.objects.create(
                account=account, business=business, operation_key=operation_key,
                source_hash=source_hash, target_language=target_language, usage_kind=usage_kind,
                source_characters=characters, credits=credits, status='reserved')
    except IntegrityError:
        BusinessTranslationCreditAccount.objects.filter(pk=account.pk).update(reserved=F('reserved') - credits)
        existing = BusinessTranslationCreditReservation.objects.filter(
            business=business, account=account, operation_key=operation_key,
            target_language=target_language).first()
        if existing:
            return existing
        raise


@transaction.atomic
def settle_job(reservation_id, translated_source_characters):
    reservation = BusinessTranslationCreditReservation.objects.select_for_update().get(pk=reservation_id)
    if reservation.status != 'reserved':
        return reservation
    actual = min(reservation.credits, ceil(max(0, translated_source_characters) / CHARACTERS_PER_CREDIT))
    account = BusinessTranslationCreditAccount.objects.select_for_update().get(pk=reservation.account_id)
    BusinessTranslationCreditAccount.objects.filter(pk=account.pk).update(
        reserved=F('reserved') - reservation.credits, consumed=F('consumed') + actual)
    reservation.settled_credits = actual
    reservation.status = 'settled' if actual else 'released'
    reservation.settled_at = timezone.now() if actual else None
    reservation.released_at = None if actual else timezone.now()
    reservation.save(update_fields=['settled_credits', 'status', 'settled_at', 'released_at'])
    return reservation


@transaction.atomic
def release_job(reservation_id):
    reservation = BusinessTranslationCreditReservation.objects.select_for_update().get(pk=reservation_id)
    if reservation.status == 'reserved':
        BusinessTranslationCreditAccount.objects.filter(pk=reservation.account_id).update(reserved=F('reserved') - reservation.credits)
        reservation.status = 'released'
        reservation.released_at = timezone.now()
        reservation.save(update_fields=['status', 'released_at'])
    return reservation


def attach_job_credits(business, row, old, source, *, registered_at=None,
                       operation_key=None, retry=False, target_scope=None, field_scope=None):
    """Reserve changed/missing V1 fields while grandfathering pre-ledger work."""
    from .business_translation import original_text_is_protected
    selected = ((business.premium_sidebar or {}).get('_claimed_listing') or {}).get('site_languages')
    if (not isinstance(selected, dict) or not isinstance(selected.get('enabled'), list)
            or not selected.get('primary') or row.get('source_language') != selected.get('primary')):
        return row
    registered_at = registered_at or owner_signup_date(business)
    if not registered_at:
        row['status'] = 'held'
        row['error'] = 'CreditsUnavailable'
        return row
    prior_hash = old.get('hash')
    source_changed = prior_hash != source['hash']
    active = [lang for lang in selected['enabled'] if lang != selected['primary']]
    if target_scope is not None:
        active = [lang for lang in active if lang in target_scope]
    old_active = old.get('active_targets') or []
    old_credit_fields = old.get('credit_fields_by_target', {})
    old_exempt = old.get('credit_exempt_fields_by_target', {})
    reservations = dict(old.get('credit_reservations_by_target', {}))
    if source_changed:
        for reservation_id in reservations.values():
            release_job(reservation_id)
        reservations = {}

    charged_by_target = {}
    exempt_by_target = {}
    blocked_by_target = {}
    exhausted = []
    changed_fields = {key for key, value in source['fields'].items()
                      if prior_hash is None or old.get('fields', {}).get(key) != value}
    grandfathered = bool(prior_hash and old.get('status') in ('pending', 'running', 'held')
                         and not old.get('credit_version'))

    for language in active:
        cells = row.get('targets', {}).get(language, {})
        pending = {key for key, cell in cells.items()
                   if cell.get('status') in ('missing', 'stale')
                   and not original_text_is_protected(key, cell, source['fields'].get(key))
                   and (field_scope is None or key in field_scope)}
        if not pending:
            continue
        was_active = language in old_active
        initial = prior_hash is None or not was_active
        previous_billable = set(old_credit_fields.get(language, [])) & pending
        previous_exempt = set(old_exempt.get(language, [])) & pending
        # A completed/failed row can be explicitly re-enqueued while its
        # original provider request is still reserved (for example, after a
        # worker-state inconsistency or authentication failure). Reuse that
        # reservation only when its persisted amount exactly matches the
        # source fields it was created for. A new UI operation ID must not
        # create a second reservation for the same pending work.
        existing_reservation_id = reservations.get(language)
        existing_reservation = None
        if existing_reservation_id and not source_changed:
            existing_reservation = BusinessTranslationCreditReservation.objects.filter(
                pk=existing_reservation_id, business=business,
                source_hash=source['hash'], target_language=language,
                status='reserved',
            ).first()
        reusable_fields = set()
        reservation_scope_unverified = False
        if existing_reservation:
            reusable_fields = previous_billable or set(pending)
            source_characters = sum(len(source['fields'].get(key, '')) for key in reusable_fields)
            expected_credits = ceil(source_characters / CHARACTERS_PER_CREDIT) if source_characters else 0
            if (not source_characters
                    or existing_reservation.source_characters != source_characters
                    or existing_reservation.credits != expected_credits):
                # Keep the live reservation attached, but do not charge again
                # when its exact field scope cannot be established safely.
                reusable_fields = set()
                reservation_scope_unverified = True
        if reservation_scope_unverified:
            billable = set()
        elif reusable_fields:
            billable = reusable_fields
        elif retry:
            billable = pending
        elif initial:
            billable = pending
        elif operation_key:
            billable = pending
        elif source_changed:
            billable = (changed_fields & pending) | previous_billable
        else:
            billable = previous_billable
        exempt = (pending - billable) if grandfathered or previous_exempt else set()
        # Missing work outside an explicit credit job is never sent to the worker.
        blocked = pending - billable - exempt
        if reservation_scope_unverified:
            blocked = set(pending)
        if billable:
            if reusable_fields:
                charged_by_target[language] = sorted(reusable_fields)
            else:
                values = [source['fields'][key] for key in sorted(billable) if key in source['fields']]
                kind = 'initial' if initial else 'incremental'
                logical_key = operation_key or reservation_operation_key(business.pk, source['hash'], language)
                reservation = reserve_job(
                    business, registered_at=registered_at, source_hash=source['hash'],
                    target_language=language, source_values=values, usage_kind=kind,
                    operation_key=logical_key,
                )
                if reservation is None:
                    blocked |= billable
                    exhausted.append(language)
                else:
                    reservations[language] = str(reservation.pk)
                    charged_by_target[language] = sorted(billable)
        if exempt:
            exempt_by_target[language] = sorted(exempt)
        if blocked:
            blocked_by_target[language] = sorted(blocked)

    row['credit_version'] = CREDIT_POLICY_VERSION
    row['credit_reservations_by_target'] = reservations
    row['credit_fields_by_target'] = charged_by_target
    row['credit_exempt_fields_by_target'] = exempt_by_target
    row['credit_blocked_fields_by_target'] = blocked_by_target
    row['credit_exhausted_targets'] = sorted(set(exhausted))
    return row
