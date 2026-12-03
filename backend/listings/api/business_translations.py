"""Owner review of the existing translation pipeline's business adapter."""
from contextlib import nullcontext
from datetime import timedelta
from uuid import NAMESPACE_URL, UUID, uuid5

from django.conf import settings
from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import UserRateThrottle
from listings.models import (Business, BusinessAdditionalLanguagePolicy, BusinessTranslation, BusinessTranslationRefresh,
                             BusinessTranslationCreditReservation)
from listings.services.business_translation import (
    PUBLIC_TARGETS, LEASE, saved_snapshot, extract_source, translation_status, digest, enqueue,
    retryable_translation_error, is_optional_translation_field,
    is_original_text_protected_field, set_original_text_preference,
    reconcile_translation_job, translation_job_has_active_attempt,
    resolve_translation_field, status as translation_review_status,
)
from listings.services.microsite_translation_locales import public_locale
from listings.services.source_language import source_language_conflict
from listings.services.translation_refresh import (
    RefreshQuotaExceeded, refresh_request_lock, refresh_usage, reserve_refresh,
)

V1_LANGUAGE_LIMIT = 3
FREE_MICROSITE_TIERS = {'free', 'claimed'}
ADDITIONAL_LANGUAGE_CHANGE_DAYS = 30


def _refresh_operation_key(payload, business):
    supplied = payload.get('operation_id')
    if supplied:
        try:
            return UUID(str(supplied))
        except (ValueError, TypeError, AttributeError):
            raise ValueError('A valid operation_id is required for each translation refresh.')
    # Compatibility for the current staging dashboard: identical retries with
    # the same revision/action/target resolve to one durable ledger operation.
    language = public_locale(payload.get('language')) if payload.get('language') else '*'
    stable = f"listacrosseu:{business.pk}:{payload.get('revision', '')}:{payload.get('action', '')}:{language}"
    return uuid5(NAMESPACE_URL, stable)


def _ineligible_translation_fields(current_fields, requested_fields, allowed_statuses):
    """Describe rejected keys while keeping batch validation all-or-nothing."""
    rejected = []
    for key in requested_fields:
        field = current_fields.get(key)
        if field is None:
            rejected.append({'key': key, 'status': 'unavailable', 'reason': 'not_in_current_source'})
        elif field['status'] not in allowed_statuses:
            rejected.append({'key': key, 'status': field['status'], 'reason': 'status_not_eligible'})
        elif field.get('owner_edited') and field['status'] == 'stale':
            rejected.append({'key': key, 'status': field['status'], 'reason': 'owner_edit_protected'})
    return rejected


def site_language_config(business, source_language, *, channel='draft', review=None):
    claimed = (business.premium_sidebar or {}).get('_claimed_listing') or {}
    raw = claimed.get('site_languages') or {}
    # Never relabel Swedish or an unresolved source as English merely because
    # the six public directory routes do not include that source language.
    primary = public_locale((raw.get('primary') if isinstance(raw, dict) else None) or source_language) or source_language or ''
    selected = raw.get('enabled') if isinstance(raw, dict) else None
    enabled = [primary] if primary else []
    if isinstance(selected, list):
        for value in selected:
            normalized = public_locale(value)
            if normalized and normalized not in enabled:
                enabled.append(normalized)
    if review is None:
        from listings.services.business_translation import status as translation_review
        review = translation_review(business, channel)

    def required_fields(fields):
        return [
            field for field in fields
            if not is_optional_translation_field(field.get('key'))
            and isinstance(field.get('source'), str)
            and field['source'].strip()
        ]

    def fields_ready(fields):
        return all(field.get('status') in ('generated', 'owner-edited', 'original-preserved')
                   and isinstance(field.get('value'), str) and bool(field['value'].strip())
                   for field in required_fields(fields))

    ready = [primary] if primary else []
    if 'languages' in review:
        for target in review['languages']:
            if target['language'] in enabled and fields_ready(target['fields']):
                ready.append(target['language'])
    else:
        for language, fields in review.get('targets', {}).items():
            if language in enabled and all(
                value in ('generated', 'owner-edited', 'original-preserved')
                for key, value in fields.items() if not is_optional_translation_field(key)
            ):
                ready.append(language)
    raw_ready = raw.get('ready') if isinstance(raw, dict) else None
    has_ready_metadata = isinstance(raw_ready, list) and bool(raw_ready)
    if not has_ready_metadata:
        for target in review.get('languages', []):
            fields = target.get('fields', [])
            if fields and fields_ready(fields):
                has_ready_metadata = True
                break
    if not has_ready_metadata:
        has_ready_metadata = any(
            fields and all(
                value in ('generated', 'owner-edited', 'original-preserved')
                for key, value in fields.items() if not is_optional_translation_field(key)
            )
            for fields in review.get('targets', {}).values()
        )
    legacy_language_unknown = (
        channel == 'published'
        and business.is_published
        and business.tier == 'claimed'
        and not primary
        and not selected
        and not ready
        and not has_ready_metadata
        and not (isinstance(raw, dict) and raw.get('primary'))
    )
    additional = [language for language in enabled if language != primary]
    secondary = next(iter(additional), None)
    policy = getattr(business, 'additional_language_policy', None)
    # Existing configurations predate the policy ledger. Until an owner changes
    # language, an existing secondary is treated as the initial selection.
    tracked_language = policy.selected_language if policy else secondary
    next_change = (policy.last_replaced_at + timedelta(days=ADDITIONAL_LANGUAGE_CHANGE_DAYS)
                   if policy and policy.last_replaced_at else None)
    eligible = next_change is None or timezone.now() >= next_change
    language_limit = V1_LANGUAGE_LIMIT
    return {
        'primary': primary,
        'enabled': enabled,
        'ready': ready,
        'legacy_language_unknown': legacy_language_unknown,
        'locked': bool(isinstance(raw, dict) and raw.get('primary')),
        'limit': language_limit,
        'replacement': {
            'current': policy.selected_language if policy and policy.selected_language in additional else secondary,
            'current_languages': additional,
            'selected_language': tracked_language,
            'remaining': 1 if eligible else 0,
            'eligible': eligible,
            'next_available_at': next_change.isoformat() if next_change else None,
        },
        'suggested_secondary': 'en' if primary and primary != 'en' else None,
    }


def review_payload(business, registered_at=None):
    snapshot = saved_snapshot(business, 'draft') or {}
    job = BusinessTranslation.objects.filter(business=business).first()
    state = job.state if job else {}
    source = extract_source(snapshot)
    language_conflict = source_language_conflict(business)
    row = state.get('channels', {}).get('draft', {})
    matches = row.get('source_language') == source['source_language']
    status = translation_status(snapshot, state, 'draft')
    readiness_review = translation_review_status(business, 'draft')
    config = site_language_config(business, status['source_language'], review=readiness_review)
    active_targets = row.get('active_targets')
    if not isinstance(active_targets, list):
        active_targets = config['enabled']
    # V1 workers deliberately ignore legacy pending rows unless the job
    # captured an explicit target scope. Do not present such a row as queued
    # work that the V1 worker can actually claim.
    explicit_active_targets = row.get('active_targets')
    draft_is_running = bool(
        matches and job and job.status == 'running'
        and state.get('active_channel') == 'draft'
        and job.updated_at > timezone.now() - LEASE
    )
    draft_is_queued = bool(
        matches and job and job.status in ('pending', 'running')
        and row.get('status') == 'pending' and not row.get('draft_only_deferred')
    )
    automatic_worker_enabled = bool(
        getattr(settings, 'MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED', False)
    )
    automatic_worker_capacity = None
    active_language = state.get('active_language') if draft_is_running else None
    if automatic_worker_enabled and draft_is_queued:
        from listings.services.translation_provider_budget import BudgetError, platform_budget_status
        try:
            budget = platform_budget_status(
                'staging' if settings.STAGING_NOINDEX is True else 'production'
            )
        except BudgetError:
            automatic_worker_capacity = 'unavailable'
        else:
            automatic_worker_capacity = (
                'paused' if budget['blocked'] or budget['remaining_requests'] < 1
                else 'available'
            )
    active_field_keys = set(state.get('active_field_keys') or []) if draft_is_running else set()
    queue_eligible = not bool(
        matches and job and job.status == 'pending' and config.get('locked')
        and (not isinstance(explicit_active_targets, list)
             or not any(language in config['enabled'] and language != config['primary']
                        for language in explicit_active_targets))
    )
    def display_status(language, key, source_value):
        cell = row.get('targets', {}).get(language, {}).get(key, {}) if matches else {}
        return resolve_translation_field(
            key,
            source_value,
            cell,
            status['targets'].get(language, {}).get(key, 'missing'),
        )

    displayed_status = row.get('status', status['status']) if matches else status['status']
    if matches and displayed_status in ('pending', 'running', 'failed'):
        relevant = [
            status['targets'].get(language, {}).get(key, 'missing')
            for language in active_targets
            if language in config['enabled'] and language != config['primary']
            for key in source['fields']
            if row.get('active_field_scope') is None or key in row.get('active_field_scope', [])
        ]
        if not any(value in ('missing', 'stale', 'failed') for value in relevant):
            displayed_status = 'done'
    elif matches and displayed_status == 'done':
        # A completed provider batch only covers active_field_scope. Do not
        # report the whole language as done when required fields outside that
        # batch still prevent the selected target from being publish-ready.
        active_languages = [
            language for language in active_targets
            if language in config['enabled'] and language != config['primary']
        ]
        if any(language not in config['ready'] for language in active_languages):
            displayed_status = 'needs_update'
    payload = {
        'revision': digest({'source': source, 'state': state, 'site_languages': config,
                            'source_language_conflict': language_conflict}),
        'site_languages': config,
        'generation_enabled': bool(getattr(settings, 'MICROSITE_TRANSLATION_GENERATION_ENABLED', False)),
        'worker_enabled': bool(getattr(settings, 'MICROSITE_TRANSLATION_WORKER_ENABLED', False)),
        'automatic_worker_enabled': automatic_worker_enabled,
        'automatic_worker_capacity': automatic_worker_capacity,
        'credits_enabled': bool(getattr(settings, 'MICROSITE_TRANSLATION_CREDITS_ENABLED', False)),
        'source_language': status['source_language'],
        'source_language_conflict': language_conflict,
        # The job may also contain an older published channel. Its pending
        # status must not make a failed V1 draft look like it is translating.
        'status': ('credits_exhausted' if matches and row.get('error') == 'CreditsExhausted' else
                   'temporarily_unavailable' if matches and row.get('error') in ('PlatformBudgetStopped', 'CreditsUnavailable') else
                   'running' if job and matches and job.status == 'running'
                   and state.get('active_channel') == 'draft' and job.updated_at > timezone.now() - LEASE
                   else displayed_status),
        'active_targets': [language for language in active_targets if language in config['enabled']],
        'queue_eligible': queue_eligible,
        'error': row.get('error', '') if matches else '',
        'languages': [{
            'language': language,
            'fields': [{
                'key': key, 'source': value,
                'value': display_status(language, key, value)['value'],
                'status': display_status(language, key, value)['status'],
                'owner_edited': row.get('targets', {}).get(language, {}).get(key, {}).get('status') == 'owner-edited',
                'keep_original': display_status(language, key, value)['keep_original'],
                'queue_status': ('generating' if draft_is_running and active_language == language
                                 and key in active_field_keys else 'queued')
                    if (draft_is_queued and language in active_targets
                        and (row.get('active_field_scope') is None
                             or key in row.get('active_field_scope', []))
                        and status['targets'].get(language, {}).get(key, 'missing') in ('missing', 'stale'))
                    else None,
                'retryable': retryable_translation_error(row.get('target_errors', {}).get(language, '')),
            } for key, value in source['fields'].items()],
        } for language in PUBLIC_TARGETS if language != status['source_language']],
    }
    if language_conflict:
        # Do not present the selected MicroSite locale as a verified source
        # language while saved owner declarations disagree.
        payload['source_language'] = ''
        payload['status'] = 'source_language_conflict'
    if registered_at is not None:
        if (config.get('locked') and config.get('enabled')
                and business.tier not in FREE_MICROSITE_TIERS
                and getattr(settings, 'MICROSITE_TRANSLATION_CREDITS_ENABLED', False)):
            from listings.services.translation_credits import balance as translation_credit_balance
            payload['translation_credits'] = translation_credit_balance(business, registered_at)
        else:
            payload['refresh_quota'] = refresh_usage(business, registered_at)
    return payload


def apply_owner_translation_edits(business, registered_at, edits, expected_revision):
    """Persist reviewed owner translation edits through the shared queue path."""
    business = Business.objects.select_for_update().get(pk=business.pk)
    current = review_payload(business, registered_at)
    if expected_revision != current['revision']:
        raise ValueError('Translations changed. Reload their status before saving.')
    if not isinstance(edits, list) or len(edits) > 100:
        raise ValueError('Choose no more than 100 translated fields to save.')
    owner_targets = {}
    for edit in edits:
        if not isinstance(edit, dict):
            raise ValueError('Choose a valid translated field to save.')
        language = public_locale(edit.get('language'))
        key, value = edit.get('key'), edit.get('value')
        if (language not in PUBLIC_TARGETS or language == current['source_language']
                or not isinstance(key, str) or not isinstance(value, str) or len(value) > 10000):
            raise ValueError('Choose a target field with at most 10000 characters.')
        language_targets = owner_targets.setdefault(language, {})
        if key in language_targets:
            raise ValueError('A translated field was submitted more than once.')
        language_targets[key] = value
    if owner_targets:
        enqueue(business, channel='draft', owner_targets=owner_targets,
                charge_credits=False, queue_work=False)
    return review_payload(business, registered_at)


class TranslationMutationThrottle(UserRateThrottle):
    rate = '30/hour'


class BusinessTranslationCreditsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        from .dashboard import _claimed_business_for_private_editing
        if not getattr(settings, 'MICROSITE_TRANSLATION_CREDITS_ENABLED', False):
            return Response({'enabled': False, 'available': 0, 'reserved': 0, 'consumed': 0})
        from listings.services.translation_credits import balance
        business = _claimed_business_for_private_editing(request, business_id)
        return Response(balance(business, request.user.date_joined))


@method_decorator(csrf_protect, name='dispatch')
class BusinessTranslationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get_throttles(self):
        return [TranslationMutationThrottle()] if self.request.method == 'POST' else []

    def get(self, request, business_id):
        from .dashboard import _claimed_business_for_private_editing
        return Response(review_payload(
            _claimed_business_for_private_editing(request, business_id), request.user.date_joined))

    def post(self, request, business_id):
        from .dashboard import _claimed_business_for_private_editing
        owned = _claimed_business_for_private_editing(request, business_id)
        action = request.data.get('action') if isinstance(request.data, dict) else None
        if action in ('refresh', 'retry', 'translate', 'generate_missing', 'regenerate') and not getattr(
                settings, 'MICROSITE_TRANSLATION_GENERATION_ENABLED', False):
            return Response({'detail': 'MicroSite translation generation is disabled.'}, status=503)
        lock = refresh_request_lock(owned.pk) if action in (
            'refresh', 'retry', 'translate', 'generate_missing', 'regenerate',
            'confirm_source_language', 'keep_original') else nullcontext()
        with lock:
            return self._post_owned(request, owned.pk)

    @transaction.atomic
    def _post_owned(self, request, business_id):
        from .dashboard import _claimed_business_for_private_editing
        payload = request.data
        action = payload.get('action') if isinstance(payload, dict) else None
        if connection.vendor == 'sqlite' and action in ('refresh', 'retry', 'translate', 'generate_missing', 'regenerate', 'confirm_source_language', 'keep_original'):
            # SQLite ignores SELECT FOR UPDATE. Acquire its writer reservation
            # before any reads in this transaction; this no-op update changes
            # no business data and serializes quota decisions in file databases.
            Business.objects.filter(pk=business_id).update(slug=F('slug'))
        owned = _claimed_business_for_private_editing(request, business_id)
        business = Business.objects.select_for_update().get(pk=owned.pk)
        actions = ('refresh', 'retry', 'translate', 'generate_missing', 'regenerate', 'edit', 'enable', 'disable', 'replace_language', 'confirm_source_language', 'set_source_language', 'keep_original')
        if not isinstance(payload, dict) or payload.get('action') not in actions:
            return Response({'detail': 'Choose a supported translation action.'}, status=400)
        current = review_payload(business, request.user.date_joined)
        operation_key = None
        if payload['action'] in ('refresh', 'retry', 'translate', 'generate_missing', 'regenerate'):
            try:
                operation_key = _refresh_operation_key(payload, business)
            except ValueError as error:
                return Response({'detail': str(error)}, status=400)
            if BusinessTranslationRefresh.objects.filter(business=business, operation_key=operation_key).exists():
                # Network retries remain successful even though the accepted
                # first request advanced the review revision.
                return Response(current)
            # V1 credit operations are the idempotency ledger for locked
            # MicroSites. Check it before the revision guard: the first
            # accepted request advances the state revision, so a network
            # retry necessarily carries the now-old revision.
            if BusinessTranslationCreditReservation.objects.filter(
                    business=business, operation_key=operation_key).exists():
                return Response(current)
            previous_job = BusinessTranslation.objects.filter(business=business).first()
            previous_draft = ((previous_job.state if previous_job else {}).get('channels', {})
                              .get('draft', {}))
            if str(operation_key) in previous_draft.get('operation_keys', []):
                return Response(current)
        if payload.get('action') == 'confirm_source_language':
            language = public_locale(payload.get('language'))
            if (payload.get('confirmed') is True and language in PUBLIC_TARGETS
                    and current['source_language_conflict'] is None
                    and current['site_languages']['primary'] == language):
                # A retried confirmation is idempotent after its first request
                # advanced the revision and queued the translation work.
                return Response(current)
        if payload.get('revision') != current['revision']:
            return Response({'detail': 'Translations changed. Reload their status before saving.'}, status=409)
        try:
            if payload['action'] == 'set_source_language':
                requested = str(payload.get('language') or '').strip().lower()
                language = public_locale(requested) if requested != 'auto' else 'auto'
                if language != 'auto' and language not in PUBLIC_TARGETS:
                    return Response({'detail': 'Choose a supported source language.'}, status=400)
                claimed = dict((business.premium_sidebar or {}).get('_claimed_listing') or {})
                selection = dict(claimed.get('site_languages') or {})
                enabled = selection.get('enabled', [])
                if not isinstance(enabled, list):
                    enabled = []
                normalized_enabled = [public_locale(item) for item in enabled]
                normalized_enabled = [item for item in normalized_enabled if item]
                if language != 'auto' and language not in normalized_enabled:
                    if len(normalized_enabled) >= V1_LANGUAGE_LIMIT:
                        return Response({
                            'detail': 'Hide an existing language before selecting a new source language. Existing language settings have not been changed.'
                        }, status=400)
                    # Add only the owner's explicitly selected language. Never
                    # evict an existing target to make room implicitly.
                    selection['enabled'] = [*enabled, language]
                if language != 'auto':
                    selection['primary'] = language
                # "auto" changes the source declaration only; it must not
                # clear or truncate the previously saved language selection.
                claimed['site_languages'] = selection
                draft = dict(claimed.get('draft') or {})
                draft['source_content_language'] = language
                claimed['draft'] = draft
                sidebar = dict(business.premium_sidebar or {})
                sidebar['_claimed_listing'] = claimed
                business.premium_sidebar = sidebar
                business.save(update_fields=['premium_sidebar'])
            elif payload['action'] == 'confirm_source_language':
                language = public_locale(payload.get('language'))
                if payload.get('confirmed') is not True or language not in PUBLIC_TARGETS:
                    return Response({'detail': 'Review the existing MicroSite text and confirm its source language.'}, status=400)
                if not current['source_language_conflict']:
                    return Response({'detail': 'There is no language conflict to correct.'}, status=400)
                claimed = dict((business.premium_sidebar or {}).get('_claimed_listing') or {})
                selection = dict(claimed.get('site_languages') or {})
                enabled = list(selection.get('enabled') or [])
                if language not in enabled:
                    if len(enabled) >= current['site_languages']['limit']:
                        return Response({'detail': 'Hide an existing target language before selecting a different source language.'}, status=400)
                    enabled.append(language)
                selection['primary'] = language
                selection['enabled'] = [language, *[item for item in enabled if item != language]]
                claimed['site_languages'] = selection
                draft = dict(claimed.get('draft') or {})
                draft['source_content_language'] = language
                for key in ('source_language', 'content_language'):
                    if key in draft:
                        draft[key] = language
                claimed['draft'] = draft
                claimed['revision'] = int(claimed.get('revision', 0)) + 1
                sidebar = dict(business.premium_sidebar or {})
                sidebar['_claimed_listing'] = claimed
                business.premium_sidebar = sidebar
                onboarding = dict(business.onboarding_source_data or {})
                onboarding['primary_language'] = language
                onboarding['primary_language_confirmed'] = True
                for key in ('source_content_language', 'source_language', 'content_language'):
                    if key in onboarding:
                        onboarding[key] = language
                business.onboarding_source_data = onboarding
                business.save(update_fields=['premium_sidebar', 'onboarding_source_data'])
                if business.tier not in FREE_MICROSITE_TIERS:
                    enqueue(business, channel='draft', credit_registered_at=request.user.date_joined)
            elif payload['action'] in ('enable', 'disable', 'replace_language'):
                language = public_locale(payload.get('language'))
                config = current['site_languages']
                if config['primary'] not in PUBLIC_TARGETS:
                    return Response({'detail': 'Confirm a source language supported by public MicroSite routes before enabling translations.'}, status=400)
                if language not in PUBLIC_TARGETS or language == config['primary']:
                    return Response({'detail': 'Choose a supported secondary language.'}, status=400)
                enabled = list(config['enabled'])
                now = timezone.now()
                secondary = next((item for item in enabled if item != config['primary']), None)
                policy, _ = BusinessAdditionalLanguagePolicy.objects.get_or_create(
                    business=business,
                    defaults={'selected_language': secondary or language},
                )
                if payload['action'] == 'replace_language':
                    if len(enabled) > config['limit']:
                        return Response({'detail': 'Language replacement is unavailable for grandfathered configurations with more than three active languages.'}, status=400)
                    additional = [item for item in enabled if item != config['primary']]
                    replacing = public_locale(payload.get('replacing_language'))
                    if not replacing and len(additional) == 1:
                        replacing = additional[0]  # Backward-compatible one-slot replacement request.
                    if replacing not in additional:
                        return Response({'detail': 'Choose one of your active additional languages to replace.'}, status=400)
                    if language in enabled:
                        return Response(current)
                    if policy.last_replaced_at:
                        eligible_at = policy.last_replaced_at + timedelta(days=ADDITIONAL_LANGUAGE_CHANGE_DAYS)
                        if now < eligible_at:
                            return Response({'detail': f'The next language change is available on {eligible_at.date().isoformat()}.'}, status=400)
                    enabled = [item for item in enabled if item != replacing]
                    enabled.append(language)
                    policy.selected_language = language
                    policy.last_replaced_at = now
                    policy.save(update_fields=['selected_language', 'last_replaced_at', 'updated_at'])
                elif payload['action'] == 'enable' and language not in enabled:
                    if len(enabled) > config['limit']:
                        return Response({'detail': 'Language changes are unavailable for grandfathered configurations with more than three active languages.'}, status=400)
                    if len(enabled) >= config['limit']:
                        return Response({'detail': 'Free MicroSites support one source language and two additional languages.'}, status=400)
                    # Adding the unused second additional-language slot is free.
                    # Re-enabling the last removed language is also free; choosing
                    # a different one is a replacement and observes the cooldown.
                    if policy.selected_language not in enabled and policy.selected_language != language:
                        eligible_at = (policy.last_replaced_at + timedelta(days=ADDITIONAL_LANGUAGE_CHANGE_DAYS)
                                       if policy.last_replaced_at else None)
                        if eligible_at and now < eligible_at:
                            return Response({'detail': f'The next language change is available on {eligible_at.date().isoformat()}.'}, status=400)
                        policy.last_replaced_at = now
                        policy.selected_language = language
                        policy.save(update_fields=['selected_language', 'last_replaced_at', 'updated_at'])
                    elif not policy.selected_language:
                        policy.selected_language = language
                        policy.save(update_fields=['selected_language', 'updated_at'])
                    enabled.append(language)
                elif payload['action'] == 'disable' and language in enabled:
                    if len(enabled) > config['limit']:
                        return Response({'detail': 'Language changes are unavailable for grandfathered configurations with more than three active languages.'}, status=400)
                    if language != config['primary'] and policy.selected_language != language:
                        policy.selected_language = language
                        policy.save(update_fields=['selected_language', 'updated_at'])
                    enabled.remove(language)
                claimed = dict((business.premium_sidebar or {}).get('_claimed_listing') or {})
                claimed['site_languages'] = {'primary': config['primary'], 'enabled': enabled}
                sidebar = dict(business.premium_sidebar or {})
                sidebar['_claimed_listing'] = claimed
                business.premium_sidebar = sidebar
                business.save(update_fields=['premium_sidebar'])
                if payload['action'] == 'disable':
                    enqueue(business, channel='draft', targets=())
            elif payload['action'] == 'keep_original':
                language = public_locale(payload.get('language'))
                key = payload.get('key')
                keep_original = payload.get('keep_original')
                config = current['site_languages']
                if (language not in PUBLIC_TARGETS or language == config['primary']
                        or language not in config['enabled']):
                    return Response({'detail': 'Choose an enabled target language.'}, status=400)
                if not isinstance(key, str) or not is_original_text_protected_field(key):
                    return Response({'detail': 'Original-text preferences are available for video titles.'}, status=400)
                if type(keep_original) is not bool:
                    return Response({'detail': 'Choose whether to keep the original video title.'}, status=400)
                current_fields = {
                    field['key']: field for item in current['languages']
                    if item['language'] == language for field in item['fields']
                }
                if key not in current_fields:
                    return Response({'detail': 'The video title is no longer in the current source.'}, status=409)
                job = BusinessTranslation.objects.select_for_update().filter(business=business).first()
                if job:
                    reconcile_translation_job(job)
                if translation_job_has_active_attempt(job):
                    return Response({'detail': 'Wait for the active translation batch to finish before changing this title preference.'}, status=409)
                set_original_text_preference(business, language, key, keep_original)
            elif payload['action'] in ('refresh', 'retry', 'translate', 'regenerate'):
                if current['source_language_conflict']:
                    return Response({**current, 'detail': 'Review the existing source text and confirm its language before translating.'}, status=409)
                config = current['site_languages']
                language = public_locale(payload.get('language')) if payload.get('language') else None
                if payload['action'] == 'translate' and (language not in PUBLIC_TARGETS
                        or language == config['primary'] or language not in config['enabled']):
                    return Response({'detail': 'Choose an enabled secondary language to translate.'}, status=400)
                if payload['action'] in ('retry', 'regenerate') and (not language
                        or language == config['primary'] or language not in config['enabled']):
                    return Response({'detail': 'Choose an enabled secondary language to retry or regenerate.'}, status=400)
                targets = (language,) if language else tuple(
                    item for item in config['enabled'] if item != config['primary'] and item in PUBLIC_TARGETS)
                if not targets:
                    return Response({'detail': 'Enable a secondary language before refreshing translations.'}, status=400)
                by_language = {item['language']: item['fields'] for item in current['languages']}
                requested_fields = payload.get('field_keys')
                field_scope = None
                scoped_fields_by_target = {}
                if requested_fields is not None:
                    if (language not in targets or not isinstance(requested_fields, list)
                            or not requested_fields or len(requested_fields) > 100
                            or any(not isinstance(key, str) for key in requested_fields)
                            or len(set(requested_fields)) != len(requested_fields)):
                        return Response({'detail': 'Choose one or more fields for the selected language.'}, status=400)
                    current_fields = {field['key']: field for field in by_language.get(language, [])}
                    allowed_statuses = ({'failed', 'missing', 'stale'} if payload['action'] == 'retry' else
                                        {'generated'} if payload['action'] == 'regenerate' else
                                        {'missing', 'stale'})
                    rejected = _ineligible_translation_fields(current_fields, requested_fields, allowed_statuses)
                    if rejected:
                        return Response({
                            'detail': 'A selected field is no longer eligible. Reload translations and try again.',
                            'ineligible_fields': rejected,
                        }, status=409)
                    scoped = []
                    for key in requested_fields:
                        field = current_fields.get(key)
                        scoped.append(field)
                    field_scope = [field['key'] for field in scoped]
                    scoped_fields_by_target[language] = scoped
                actionable = {
                    target: scoped_fields_by_target.get(target, by_language.get(target, []))
                    for target in targets
                }
                changed = any(any(field['status'] in ('missing', 'stale')
                                  for field in actionable[target]) for target in targets)
                failed_retry = payload['action'] in ('retry', 'translate') and any(
                    any(field['status'] == 'failed'
                        for field in actionable[target]) for target in targets)
                if not changed and not failed_retry:
                    if payload['action'] != 'regenerate' or not any(
                            any(field['status'] == 'generated' for field in actionable[target])
                            for target in targets):
                        return Response(current)
                job = BusinessTranslation.objects.select_for_update().filter(business=business).first()
                if job:
                    reconcile_translation_job(job)
                draft_row = (job.state.get('channels', {}).get('draft', {}) if job else {})
                if draft_row.get('rollout'):
                    return Response({'detail': 'Translation review is currently managed by an approved rollout.'}, status=409)
                if current['site_languages'].get('locked'):
                    # An explicit language action narrows the queued target
                    # set even if another target was already pending. A
                    # legacy pending row without this scope is repaired by
                    # the ordinary Update Translations action.
                    pending_targets = set(draft_row.get('active_targets') or [])
                    already_pending = (draft_row.get('status') == 'pending'
                                       and set(targets).issubset(pending_targets))
                    actively_running = bool(
                        job and job.status == 'running'
                        and job.state.get('active_channel') == 'draft'
                        and job.updated_at > timezone.now() - LEASE
                        and set(targets).issubset(pending_targets))
                    if field_scope is not None and (already_pending or actively_running):
                        return Response({'detail': 'A translation is already in progress. Wait for it to finish before translating selected video fields.'}, status=409)
                    if (not failed_retry and payload['action'] != 'translate'
                            and (already_pending or actively_running)):
                        return Response(current)
                    updated = enqueue(
                        business, channel='draft', targets=targets, target_scope=targets,
                        retry=failed_retry,
                        retry_language=language if (failed_retry or payload['action'] == 'regenerate') else None,
                        regenerate=payload['action'] == 'regenerate',
                        field_scope=field_scope,
                        credit_registered_at=request.user.date_joined,
                        credit_operation_key=operation_key,
                        charge_credits=business.tier not in FREE_MICROSITE_TIERS,
                    )
                    refreshed = review_payload(business, request.user.date_joined)
                    if updated and updated.state.get('channels', {}).get('draft', {}).get('error') == 'CreditsExhausted':
                        return Response({**refreshed, 'detail': 'Translation credits exhausted for this monthly period.'}, status=429)
                else:
                    quota = current['refresh_quota']
                    if quota['remaining'] <= 0:
                        return Response({'detail': 'The five monthly MicroSite translation refreshes have been used.',
                                         'refresh_quota': quota}, status=429)
                    try:
                        _, created = reserve_refresh(business, operation_key, request.user.date_joined)
                    except RefreshQuotaExceeded:
                        quota = refresh_usage(business, request.user.date_joined)
                        return Response({'detail': 'The five monthly MicroSite translation refreshes have been used.',
                                         'refresh_quota': quota}, status=429)
                    if not created:
                        return Response(review_payload(business, request.user.date_joined))
                    enqueue(business, channel='draft', targets=targets, target_scope=targets,
                            retry=failed_retry,
                            retry_language=language if (failed_retry or payload['action'] == 'regenerate') else None,
                            regenerate=payload['action'] == 'regenerate',
                            field_scope=field_scope,
                            refresh_operation_key=operation_key,
                            charge_credits=business.tier not in FREE_MICROSITE_TIERS)
            elif payload['action'] == 'generate_missing':
                if current['source_language_conflict']:
                    return Response({**current, 'detail': 'Confirm the source content language before generating translations.'}, status=409)
                config = current['site_languages']
                language = public_locale(payload.get('language')) if payload.get('language') else None
                if (not config.get('locked') or language not in PUBLIC_TARGETS
                        or language == config['primary'] or language not in config['enabled']):
                    return Response({'detail': 'Choose an enabled secondary language on a locked MicroSite.'}, status=400)
                by_language = {item['language']: item['fields'] for item in current['languages']}
                requested_fields = payload.get('field_keys')
                current_fields = {field['key']: field for field in by_language.get(language, [])}
                if requested_fields is None:
                    missing_fields = [field['key'] for field in by_language.get(language, [])
                                      if field['status'] in ('missing', 'stale')
                                      and isinstance(field.get('source'), str)
                                      and field['source'].strip()]
                else:
                    if (not isinstance(requested_fields, list) or not requested_fields
                            or len(requested_fields) > 100
                            or any(not isinstance(key, str) for key in requested_fields)
                            or len(set(requested_fields)) != len(requested_fields)):
                        return Response({'detail': 'Choose one or more currently missing fields for the selected language.'}, status=400)
                    missing_fields = []
                    for key in requested_fields:
                        field = current_fields.get(key)
                        rejected = _ineligible_translation_fields(current_fields, [key], {'missing', 'stale', 'failed'})
                        if rejected:
                            return Response({
                                'detail': 'A selected field is no longer eligible for this batch. Reload translations and try again.',
                                'ineligible_fields': rejected,
                            }, status=409)
                        missing_fields.append(key)
                if not missing_fields:
                    return Response(current)
                job = BusinessTranslation.objects.select_for_update().filter(business=business).first()
                if job:
                    reconcile_translation_job(job)
                draft_row = (job.state.get('channels', {}).get('draft', {}) if job else {})
                if draft_row.get('rollout'):
                    return Response({'detail': 'Translation review is currently managed by an approved rollout.'}, status=409)
                active_job = bool(
                    job and draft_row.get('status') in ('pending', 'running')
                    and (job.status == 'pending' or job.status == 'running'
                         and job.updated_at > timezone.now() - LEASE)
                )
                if active_job:
                    if language in draft_row.get('active_targets', []):
                        return Response(current)
                    return Response({'detail': 'Another translation is already in progress. Try again when it finishes.'}, status=409)
                if business.tier in FREE_MICROSITE_TIERS:
                    quota = current.get('refresh_quota') or refresh_usage(business, request.user.date_joined)
                    if quota['remaining'] <= 0:
                        return Response({'detail': 'The five monthly MicroSite translation refreshes have been used.',
                                         'refresh_quota': quota}, status=429)
                    try:
                        _, created = reserve_refresh(business, operation_key, request.user.date_joined)
                    except RefreshQuotaExceeded:
                        quota = refresh_usage(business, request.user.date_joined)
                        return Response({'detail': 'The five monthly MicroSite translation refreshes have been used.',
                                         'refresh_quota': quota}, status=429)
                    if not created:
                        return Response(review_payload(business, request.user.date_joined))
                    selected_failure = any(current_fields[key]['status'] == 'failed'
                                           for key in missing_fields)
                    enqueue(business, channel='draft', targets=(language,), target_scope=(language,),
                            retry=selected_failure,
                            retry_language=language if selected_failure else None,
                            field_scope=missing_fields, refresh_operation_key=operation_key,
                            charge_credits=False)
                else:
                    selected_failure = any(current_fields[key]['status'] == 'failed'
                                           for key in missing_fields)
                    updated = enqueue(
                        business, channel='draft', targets=(language,), target_scope=(language,),
                        retry=selected_failure,
                        retry_language=language if selected_failure else None,
                        field_scope=missing_fields, credit_registered_at=request.user.date_joined,
                        credit_operation_key=operation_key,
                        charge_credits=True,
                    )
                    refreshed = review_payload(business, request.user.date_joined)
                    if updated and updated.state.get('channels', {}).get('draft', {}).get('error') == 'CreditsExhausted':
                        return Response({**refreshed, 'detail': 'Translation credits exhausted for this monthly period.'}, status=429)
            else:
                apply_owner_translation_edits(
                    business, request.user.date_joined,
                    [{'language': payload.get('language'), 'key': payload.get('key'), 'value': payload.get('value')}],
                    current['revision'],
                )
        except ValueError as error:
            return Response({'detail': str(error)}, status=400)
        return Response(review_payload(business, request.user.date_joined))

